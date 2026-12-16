#!/bin/sh
# deploy.sh — kept for the commands already written down (REQ-012/013, the plan). Every site now deploys with the one
# script of the site standard (sites #528): packages/front-edge/bin/site-deploy.sh. The previous version of this file
# is in git at tag rewize-v0.1.0 (apps/rewize/scripts/deploy.sh).
#   apps/rewize/scripts/deploy.sh <tag|commit> [--early] [--yes]   =   site-deploy.sh rewize <tag|commit> [--early] [--yes]
exec sh "$(git rev-parse --show-toplevel)/packages/front-edge/bin/site-deploy.sh" rewize "$@"
