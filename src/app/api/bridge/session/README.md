# session

## Purpose

Lets an open Bluetooth bridge tab tell "signed out" from "cannot reach
PrintKit" before it calls an action that a sign-out could redirect, and lets it
know whether a page refresh would be redirected.

## Contents

- `route.ts` — `GET`. 204 while the session is valid, 401 when signed out,
  503 when the auth server cannot answer. With `?gate=1` a signed-in user also
  gets the layout's terms check: 403 when the page would redirect to
  `/legal/accept`, 503 when the check fails. `AutoRefresh` uses that form; claim,
  heartbeat and result saving use the plain one, so new terms never stop printing.
- `route.test.ts` — both forms, and that the proxy does not redirect it.

## Parent

[bridge](../README.md)
