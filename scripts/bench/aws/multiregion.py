#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# Multi-region benchmark on AWS, driven entirely over AWS's HTTPS APIs (no SSH):
# 4 validators in 4 regions + 1 load generator. Machines boot from user-data,
# pull their files from S3 through presigned GETs and report back through
# presigned PUTs. Every resource is tagged with the run id; `down` deletes
# exactly those and nothing else.
#
#   scripts/bench/aws/multiregion.py up        # launch, build genesis, start
#   scripts/bench/aws/multiregion.py status    # progress + per-validator status
#   scripts/bench/aws/multiregion.py collect   # results -> docs/benchmarks/raw/aws
#   scripts/bench/aws/multiregion.py down      # terminate, delete SGs + bucket
#
# Needs AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, boto3, and built binaries
# (chain/build/vaporchaind, tools/loadgen/bin/loadgen). State lives in
# $STATE (default .aws-bench/state.json, gitignored with the keys it holds).
import gzip
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time
from datetime import datetime, timezone

import boto3
from botocore.config import Config

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
WORK = os.environ.get("BENCH_DIR", os.path.join(ROOT, ".aws-bench"))
STATE = os.environ.get("STATE", os.path.join(WORK, "state.json"))
HOME_REGION = "ap-south-1"  # bucket + load generator
VALIDATORS = [("val0-mumbai", "ap-south-1"), ("val1-singapore", "ap-southeast-1"),
              ("val2-frankfurt", "eu-central-1"), ("val3-virginia", "us-east-1")]
LOADGEN = ("loadgen-mumbai", HOME_REGION)
ITYPE = os.environ.get("INSTANCE_TYPE", "m7i-flex.large")
CHAIN_ID = "vapor-aws-1"
URL_TTL = 12 * 3600
PORTS = [26656, 26657, 1317, 8545]


def log(*a):
    print(f"[{datetime.now(timezone.utc):%H:%M:%S}]", *a, file=sys.stderr, flush=True)


def ec2(region):
    return boto3.client("ec2", region_name=region)


def s3():
    return boto3.client("s3", region_name=HOME_REGION,
                        config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}))


def load_state():
    return json.load(open(STATE)) if os.path.exists(STATE) else {}


def save_state(st):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    json.dump(st, open(STATE, "w"), indent=2)


def presign(bucket, key, method):
    op = "get_object" if method == "GET" else "put_object"
    return s3().generate_presigned_url(op, Params={"Bucket": bucket, "Key": key}, ExpiresIn=URL_TTL)


def ubuntu_ami(region):
    imgs = ec2(region).describe_images(Owners=["099720109477"], Filters=[
        {"Name": "name", "Values": ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]},
        {"Name": "state", "Values": ["available"]}])["Images"]
    return sorted(imgs, key=lambda i: i["CreationDate"])[-1]["ImageId"]


def tags(st, name):
    return [{"ResourceType": rt, "Tags": [{"Key": "Name", "Value": f"vapor-bench-{name}"},
                                          {"Key": "vapor-bench", "Value": st["run"]}]}
            for rt in ("instance", "volume")]


def fill(template, **kw):
    s = open(os.path.join(ROOT, "scripts/bench/aws", template)).read()
    for k, v in kw.items():
        s = s.replace(f"@@{k}@@", v)
    return s


def cmd_up():
    st = load_state()
    if st.get("instances"):
        sys.exit(f"run {st['run']} already up; `down` first")
    run = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    acct = boto3.client("sts").get_caller_identity()["Account"]
    st = {"run": run, "bucket": f"vapor-bench-{acct}-{run}", "instances": {}, "sgs": {}}
    save_state(st)
    b = st["bucket"]
    log("bucket", b)
    s3().create_bucket(Bucket=b, CreateBucketConfiguration={"LocationConstraint": HOME_REGION})
    s3().put_public_access_block(Bucket=b, PublicAccessBlockConfiguration={
        "BlockPublicAcls": True, "IgnorePublicAcls": True, "BlockPublicPolicy": True, "RestrictPublicBuckets": True})
    s3().put_bucket_tagging(Bucket=b, Tagging={"TagSet": [{"Key": "vapor-bench", "Value": run}]})

    binp = os.path.join(ROOT, "chain/build/vaporchaind")
    gz = os.path.join(WORK, "vaporchaind.gz")
    with open(binp, "rb") as f, gzip.open(gz, "wb", compresslevel=6) as g:
        shutil.copyfileobj(f, g)
    log("uploading binary", os.path.getsize(gz) // 2**20, "MiB")
    s3().upload_file(gz, b, "bin/vaporchaind.gz")
    # prove the presigned PUT/GET path works before paying for any machine
    probe = os.path.join(WORK, "probe.txt")
    open(probe, "w").write(run)
    subprocess.run(["curl", "-sf", "-X", "PUT", "--upload-file", probe, presign(b, "probe.txt", "PUT")], check=True)
    got = subprocess.run(["curl", "-sf", presign(b, "probe.txt", "GET")], check=True, capture_output=True, text=True).stdout
    assert got == run, got

    # one security group per region; ingress is added once every IP is known
    for _, region in VALIDATORS + [LOADGEN]:
        if region in st["sgs"]:
            continue
        c = ec2(region)
        vpc = c.describe_vpcs(Filters=[{"Name": "is-default", "Values": ["true"]}])["Vpcs"][0]["VpcId"]
        sg = c.create_security_group(GroupName=f"vapor-bench-{run}", Description="VaporChain multi-region benchmark",
                                     VpcId=vpc, TagSpecifications=[{"ResourceType": "security-group", "Tags": [
                                         {"Key": "vapor-bench", "Value": run}]}])["GroupId"]
        st["sgs"][region] = sg
        save_state(st)

    def launch(name, region, user_data):
        c = ec2(region)
        r = c.run_instances(ImageId=ubuntu_ami(region), InstanceType=ITYPE, MinCount=1, MaxCount=1,
                            SecurityGroupIds=[st["sgs"][region]], UserData=user_data,
                            InstanceInitiatedShutdownBehavior="terminate",
                            BlockDeviceMappings=[{"DeviceName": "/dev/sda1", "Ebs": {
                                "VolumeSize": 20, "VolumeType": "gp3", "DeleteOnTermination": True}}],
                            MetadataOptions={"HttpTokens": "required"},
                            TagSpecifications=tags(st, name))
        iid = r["Instances"][0]["InstanceId"]
        st["instances"][name] = {"region": region, "id": iid}
        save_state(st)
        log("launched", name, region, iid)

    for name, region in VALIDATORS:
        ud = fill("validator-boot.sh",
                  BIN_URL=presign(b, "bin/vaporchaind.gz", "GET"),
                  NODE_URL=presign(b, f"nodes/{name}.tgz", "GET"),
                  STATUS_PUT=presign(b, f"out/{name}/status.json", "PUT"),
                  LOG_PUT=presign(b, f"out/{name}/node.log.gz", "PUT"),
                  BOOT_PUT=presign(b, f"out/{name}/boot.log", "PUT"),
                  CHAIN_ID=CHAIN_ID)
        launch(name, region, ud)
    ud = fill("loadgen-boot.sh",
              BUNDLE_URL=presign(b, "loadgen/bundle.tgz", "GET"),
              PROGRESS_PUT=presign(b, "out/loadgen/progress.log", "PUT"),
              RESULTS_PUT=presign(b, "out/loadgen/results.tgz", "PUT"))
    launch(LOADGEN[0], LOADGEN[1], ud)

    # public IPs
    for name, inst in st["instances"].items():
        c = ec2(inst["region"])
        c.get_waiter("instance_running").wait(InstanceIds=[inst["id"]])
        d = c.describe_instances(InstanceIds=[inst["id"]])["Reservations"][0]["Instances"][0]
        inst["ip"] = d["PublicIpAddress"]
        inst["launched"] = d["LaunchTime"].isoformat()
        save_state(st)
        log(name, inst["ip"])

    # ingress: validators accept p2p/RPC only from the other machines of this run
    ips = sorted({i["ip"] for i in st["instances"].values()})
    for name, region in VALIDATORS:
        try:
            ec2(region).authorize_security_group_ingress(GroupId=st["sgs"][region], IpPermissions=[
                {"IpProtocol": "tcp", "FromPort": p, "ToPort": p, "IpRanges": [{"CidrIp": f"{ip}/32"} for ip in ips]}
                for p in PORTS])
        except Exception as e:  # same region/SG shared by val0 and loadgen
            if "Duplicate" not in str(e):
                raise

    build_network(st)
    log("up: validators will start as soon as they fetch their homes; run `status`")


def sh(*args, env=None):
    return subprocess.run(args, check=True, capture_output=True, text=True, env=env).stdout


def build_network(st):
    """Genesis exactly as the localnet makes it (gentx/collect-gentxs, mainnet
    params, 200 funded load accounts), then rewritten for one node per host."""
    net = os.path.join(WORK, "net")
    env = dict(os.environ, NET_DIR=net, CHAIN_ID=CHAIN_ID)
    log("building genesis")
    sh(os.path.join(ROOT, "scripts/localnet/localnet.sh"), "init", str(len(VALIDATORS)), "200", env=env)
    binp = os.path.join(ROOT, "chain/build/vaporchaind")
    ids = [sh(binp, "comet", "show-node-id", "--home", f"{net}/node{i}").strip() for i in range(len(VALIDATORS))]
    ip = [st["instances"][n]["ip"] for n, _ in VALIDATORS]
    peers = ",".join(f"{ids[i]}@{ip[i]}:26656" for i in range(len(VALIDATORS)))
    b = st["bucket"]
    for i, (name, _) in enumerate(VALIDATORS):
        h = f"{net}/node{i}"
        c = open(f"{h}/config/config.toml").read()
        c = re.sub(r'^laddr = "tcp://127\.0\.0\.1:\d+57"', 'laddr = "tcp://0.0.0.0:26657"', c, flags=re.M)
        c = re.sub(r'^laddr = "tcp://127\.0\.0\.1:\d+56"', 'laddr = "tcp://0.0.0.0:26656"', c, flags=re.M)
        c = re.sub(r'^external_address = ".*"', f'external_address = "{ip[i]}:26656"', c, flags=re.M)
        c = re.sub(r'^persistent_peers = ".*"', f'persistent_peers = "{peers}"', c, flags=re.M)
        c = re.sub(r'^allow_duplicate_ip = true', 'allow_duplicate_ip = false', c, flags=re.M)
        c = re.sub(r'^prometheus_listen_addr = ".*"', 'prometheus_listen_addr = "127.0.0.1:26660"', c, flags=re.M)
        a = open(f"{h}/config/app.toml").read()
        a = re.sub(r'^address = "tcp://127\.0\.0\.1:\d+"', 'address = "tcp://0.0.0.0:1317"', a, flags=re.M)
        a = re.sub(r'^address = "127\.0\.0\.1:9\d+"', 'address = "127.0.0.1:9090"', a, flags=re.M)
        a = re.sub(r'^address = "127\.0\.0\.1:8\d+"', 'address = "0.0.0.0:8545"', a, flags=re.M)
        a = re.sub(r'^ws-address = ".*"', 'ws-address = "127.0.0.1:8546"', a, flags=re.M)
        open(f"{h}/config/config.toml", "w").write(c)
        open(f"{h}/config/app.toml", "w").write(a)
        for want in ('laddr = "tcp://0.0.0.0:26656"', 'laddr = "tcp://0.0.0.0:26657"', f'external_address = "{ip[i]}:26656"'):
            assert want in c, (name, want)
        for want in ('address = "tcp://0.0.0.0:1317"', 'address = "0.0.0.0:8545"'):
            assert want in a, (name, want)
        buf = io.BytesIO()
        with tarfile.open(fileobj=buf, mode="w:gz") as t:
            t.add(h, arcname="home")
            p = "".join(f"{n} {ip[j]}\n" for j, (n, _) in enumerate(VALIDATORS) if j != i).encode()
            ti = tarfile.TarInfo("peers.txt"); ti.size = len(p)
            t.addfile(ti, io.BytesIO(p))
        s3().put_object(Bucket=b, Key=f"nodes/{name}.tgz", Body=buf.getvalue())
        log("published home for", name)

    acc = json.load(open(f"{net}/accounts.json"))
    sponsor = "0x" + sh(binp, "keys", "unsafe-export-eth-key", "bundler", "--keyring-backend", "test",
                        "--home", f"{net}/node0").strip()
    vals = " ".join(f"{n}={ip[i]}" for i, (n, _) in enumerate(VALIDATORS))
    envsh = (f"VALS='{vals}'\nUSDC='{acc['tusdc']}'\nSPONSOR_KEY='{sponsor}'\nBUNDLER_HEX='{acc['bundler_hex']}'\n"
             + "".join(f"{k}='{os.environ[k]}'\n" for k in ("RUNS", "DURATION", "IDLE_SEC") if k in os.environ))
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as t:
        for rel in ("tools/loadgen/bin/loadgen", "scripts/bench/load-campaign.sh", "scripts/bench/chain-window.py",
                    "scripts/bench/block-times.py", "scripts/bench/aws/run-campaign.sh"):
            t.add(os.path.join(ROOT, rel), arcname=rel)
        e = envsh.encode(); ti = tarfile.TarInfo("env.sh"); ti.size = len(e)
        t.addfile(ti, io.BytesIO(e))
    s3().put_object(Bucket=b, Key="loadgen/bundle.tgz", Body=buf.getvalue())
    log("published load-generator bundle")


def get_obj(key):
    try:
        return s3().get_object(Bucket=load_state()["bucket"], Key=key)["Body"].read()
    except s3().exceptions.NoSuchKey:
        return None


def cmd_status():
    st = load_state()
    for name, _ in VALIDATORS:
        raw = get_obj(f"out/{name}/status.json")
        if not raw:
            print(f"{name:16} no status yet"); continue
        try:
            j = json.loads(raw)
            si = (j.get("status") or {}).get("result", {}).get("sync_info", {})
            print(f"{name:16} h={si.get('latest_block_height')} catching_up={si.get('catching_up')} "
                  f"peers={j.get('net_info_peers')} load={j.get('loadavg')} disk={j.get('disk_used')}")
        except ValueError:
            print(f"{name:16} status unparsable: {raw[:200]!r}")
    p = get_obj("out/loadgen/progress.log")
    print("--- loadgen progress ---")
    print(p.decode()[-6000:] if p else "(none yet)")
    print("results ready" if get_obj("out/loadgen/results.tgz") else "results not ready")


def cmd_collect():
    st = load_state()
    out = os.path.join(ROOT, "docs/benchmarks/raw/aws")
    os.makedirs(out, exist_ok=True)
    r = get_obj("out/loadgen/results.tgz")
    if r:
        with tarfile.open(fileobj=io.BytesIO(r)) as t:
            for m in t.getmembers():
                if m.isfile():
                    m.name = os.path.basename(m.name)
                    t.extract(m, out)
    rtt = {}
    for name, _ in VALIDATORS:
        raw = get_obj(f"out/{name}/status.json")
        if raw:
            rtt[name] = json.loads(raw).get("rtt")
        lg = get_obj(f"out/{name}/node.log.gz")
        if lg:
            open(os.path.join(WORK, f"{name}.node.log.gz"), "wb").write(lg)
    json.dump(rtt, open(os.path.join(out, "rtt-validators.json"), "w"), indent=2)
    meta = {"run": st["run"], "instance_type": ITYPE, "chain_id": CHAIN_ID,
            "machines": {n: {"region": i["region"], "launched": i.get("launched")} for n, i in st["instances"].items()}}
    json.dump(meta, open(os.path.join(out, "run.json"), "w"), indent=2)
    log("collected into", out)


def cmd_down():
    st = load_state()
    if not st:
        sys.exit("no state")
    ended = {}
    for name, inst in st.get("instances", {}).items():
        c = ec2(inst["region"])
        c.terminate_instances(InstanceIds=[inst["id"]])
        log("terminating", name, inst["id"])
    for name, inst in st.get("instances", {}).items():
        c = ec2(inst["region"])
        c.get_waiter("instance_terminated").wait(InstanceIds=[inst["id"]])
        d = c.describe_instances(InstanceIds=[inst["id"]])["Reservations"][0]["Instances"][0]
        m = re.search(r"\((\d{4}-\d\d-\d\d \d\d:\d\d:\d\d) GMT\)", d.get("StateTransitionReason", ""))
        ended[name] = m.group(1) if m else None
        log("terminated", name, ended[name])
    for region, sg in st.get("sgs", {}).items():
        for _ in range(20):
            try:
                ec2(region).delete_security_group(GroupId=sg); log("deleted sg", region, sg); break
            except Exception as e:
                if "DependencyViolation" not in str(e):
                    raise
                time.sleep(10)
    b = st.get("bucket")
    if b:
        cl = s3()
        while True:
            objs = cl.list_objects_v2(Bucket=b).get("Contents", [])
            if not objs:
                break
            cl.delete_objects(Bucket=b, Delete={"Objects": [{"Key": o["Key"]} for o in objs]})
        cl.delete_bucket(Bucket=b)
        log("deleted bucket", b)
    hours = {}
    for name, inst in st.get("instances", {}).items():
        if not inst.get("launched"):  # `up` failed before this machine reported; nothing to bill-estimate
            hours[name] = None
            continue
        t0 = datetime.fromisoformat(inst["launched"])
        t1 = datetime.strptime(ended[name], "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc) if ended.get(name) else datetime.now(timezone.utc)
        hours[name] = round((t1 - t0).total_seconds() / 3600, 3)
    st["terminated"] = ended
    st["instance_hours"] = hours
    st["instances_done"] = st.pop("instances")
    save_state(st)
    print(json.dumps({"instance_hours": hours, "total_instance_hours": round(sum(h for h in hours.values() if h), 3)}, indent=2))


if __name__ == "__main__":
    {"up": cmd_up, "status": cmd_status, "collect": cmd_collect, "down": cmd_down}[sys.argv[1]]()
