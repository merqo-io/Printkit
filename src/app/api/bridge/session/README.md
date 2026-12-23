# session

## Purpose

Lets an open Bluetooth bridge tab tell "signed out" from "cannot reach
PrintKit" before it calls an action that a sign-out could redirect.

## Contents

- `route.ts` — `GET`. 204 while the session is valid, 401 when signed out,
  503 when the auth server cannot answer.
- `route.test.ts` — the three answers, and that the proxy does not redirect it.

## Parent

[bridge](../README.md)
