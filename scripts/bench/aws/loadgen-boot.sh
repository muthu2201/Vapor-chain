#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) 2026 VaporChain / muthu2201
# Provenance: VAPOR-6eabb1be532bdef4
#
# EC2 user-data for the load-generator machine (placeholders filled by
# scripts/bench/aws/multiregion.py). Waits for its bundle (loadgen, bench
# scripts, endpoints), then runs scripts/bench/aws/run-campaign.sh and
# streams progress + results back to S3 through presigned PUTs.
# everything also goes to the serial console (ec2 get-console-output)
exec > >(tee /var/log/vapor-bench.log >/dev/console) 2>&1
set -x
BUNDLE_URL='@@BUNDLE_URL@@'
PROGRESS_PUT='@@PROGRESS_PUT@@'
RESULTS_PUT='@@RESULTS_PUT@@'
W=/opt/vapor
mkdir -p $W && cd $W
put() { curl -s --retry 3 -X PUT --upload-file "$1" "$2" >/dev/null; }

export DEBIAN_FRONTEND=noninteractive
for _ in 1 2 3 4 5; do apt-get update -qq && apt-get install -y -qq jq >/dev/null && break; sleep 10; done
until curl -sf -o bundle.tgz "$BUNDLE_URL"; do sleep 5; done
tar xzf bundle.tgz # -> repo layout + env.sh

touch progress.log
command -v jq >/dev/null || echo 'FATAL: jq missing' >>progress.log
(while true; do cp progress.log p.txt; put p.txt "$PROGRESS_PUT"; sleep 20; done) &
ulimit -n 65536
bash scripts/bench/aws/run-campaign.sh >>progress.log 2>&1
echo "CAMPAIGN_EXIT=$?" >>progress.log
tar czf results.tgz results progress.log
put results.tgz "$RESULTS_PUT"
cp progress.log p.txt && put p.txt "$PROGRESS_PUT"
