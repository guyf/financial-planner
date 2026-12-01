# Questions to ask

Ask a few at a time, in plain language, and explain why each matters. Accept rough numbers. Never ask for account numbers, passwords or anything identifying: none is needed. Write the answers to `.planner/profile.json` in the shape of `profileSchema` in `tools/setup/profile.ts` (the tool rejects anything it does not know), and read the result back in words before loading it.

All money is in pounds. All of this is held only in their own database, and they can change it later.

## About the household
- How many adults share these finances (1 or 2), and how many children? (`adults`, `children`. Allowances in the forecast scale with adults. Children matter only for Junior ISAs.)
- Roughly how many years should the forecast look ahead? Default 40. (`assumptions.years`)

## Spending
Explain that the forecast needs one number above all: what the household spends in a year, excluding one-off big items. Offer these groups and let them rename, merge, add or drop any:

| Group | Typical categories |
|---|---|
| Housing and bills | Mortgage or rent, Council tax, Energy, Water, Internet and phone, Insurance |
| Food and household | Groceries, Household items |
| Transport | Fuel, Public transport, Car costs |
| Family and leisure | Children, Holidays, Eating out, Hobbies, Subscriptions |
| Health and personal | Health, Clothing, Gifts |

For each group, ask for a typical **monthly** amount (`spending[].monthlyPounds`) and which categories they want (`categories`). Suggest checking a few bank statements or card bills if they are unsure. Big one-off costs such as a roof or a car belong in step "One-off items" below, not here.

## Income
- Typical **monthly take-home** pay for the household, after tax, if they want it shown next to the budget (`monthlyTakeHomePounds`). It does not affect the forecast.
- Pensions (these do feed the forecast). For each: a **state pension** (the year it starts, and the yearly amount in today's money) or a **deferred defined-benefit pension** (start year, the amount quoted, and the year the quote was for). To find the state pension start year and current full amount, send them to the gov.uk "Check your State Pension" service rather than guessing, and check the current figures there yourself. (`pensions`)
- Any other income they expect later, such as an inheritance or sale of a property: see one-off items.

## Money they hold
- Cash and savings accounts: a name and today's balance, and whether it is an emergency reserve that the forecast may spend first (`cashAccounts`).
- Investments, one line each: name, provider name, type (`isa`, `sipp`, `gia`, `bond` for an investment bond, `jisa`), today's value, and the date of that value (`investments`). Explain that they can upload quarterly statements later on the Investments page, which gives performance figures this single value cannot.

## One-off items
Future one-off money in or out, with a year: a new roof, a car, school fees, an inheritance, a property sale. Money in is positive, money out is negative (`oneOffs`).

## Assumptions
Explain each in a sentence and offer the defaults. These come from `tools/setup/profile.ts` and are only starting points. Allowances and rules change, so check gov.uk for the current figures before accepting them.

- Investment growth a year before inflation (default 4%), the tax rate on gains and taxable income (default 20%), and how many years of past inflation to average (default 10). (`assumptions`)
- Allowances for capital gains tax and income tax, and the yearly tax-free allowance for an investment bond (defaults scale with adults). (`assumptions`)
- How much of inflation the state pension keeps up with (`assumptions.statePensionUprating`, 1 means all of it).
- Pension tax-free lump sum rules and the yearly ISA top-up (`rules`; defaults in `src/core/forecast/household.ts`).

Do not tell them which values to choose beyond explaining the trade-off. If they ask what is sensible, say that is a question for a regulated adviser, and show what the defaults are.

## Notes for the categoriser (only if they will connect a bank)
Anything particular about their spending that would help sort transactions, such as which shop sells what or which payee is a childminder (`categorisationNotes`). No names of people are needed.

## Bank connection
Do they want to connect a bank now, later, or never? The app works without one. Without it, the dashboard shows their budget and take-home, and the forecast uses the budget. (Handled in step 8 of the playbook.)
