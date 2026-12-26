---
title: Circular Transfer (Laundering Ring) Policy
type: internal_policy
synthetic: true
jurisdiction: US-style demo (USD)
version: 1.0
---
# Circular Transfer (Laundering Ring) Policy

> Made up for the FortressLedger demo. Not legal or regulatory text.

## RNG-1 Definition
Money leaves an account, passes through other accounts and returns to it.

## RNG-2 Qualifying loop
Starts and ends at the reviewed account, moves forward in time within 72 hours, keeps amounts within 25% of the first hop and is at least $500.

## RNG-3 Not a loop
Open chains that do not return, returns after a long gap, and unrelated small payments between the same people.

## RNG-4 Legitimate explanations
Friends splitting bills, refunds, loan repayments and transfers between related businesses with documented purpose.

## RNG-5 Rating
A loop alone is never HIGH. Rate MEDIUM, and HIGH only with another independent signal.

## RNG-6 Evidence required
Show the masked path, the amount range and the elapsed time.
