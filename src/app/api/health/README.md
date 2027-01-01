# health

## Purpose

`GET /api/health` is the liveness probe for CI's smoke gate and uptime checks. It needs no sign-in or database and answers 200 with `status` and `timestamp` only, so it exposes nothing about the deployment.

## Parent

[PrintKit](../../../../README.md)
