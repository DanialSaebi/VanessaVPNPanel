#!/bin/sh
# The services and the management tools now ship as a single version.
set -eu
exec sh "$(dirname "$0")/up.sh" "$@"
