#!/bin/sh

cd "$(dirname "$0")"

pnpm build
pnpm e2e
