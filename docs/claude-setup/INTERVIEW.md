# Questions to ask

Ask a few at a time, in plain language, and explain why each matters. Accept rough numbers. Never ask for account numbers, passwords or anything identifying: none is needed. Write the answers to `.planner/profile.json` in the shape of `profileSchema` in `tools/setup/profile.ts` (the tool rejects anything it does not know), and read the result back in words before loading it.

All money is in pounds. All of this is held only in their own database, and they can change it later.

## Start with these three
Ask them first, because the answers decide the rest of the setup.

1. **Do you want to link your bank?** Yes now, later, or never. The app works without one: the dashboard and forecast then use the monthly budgets below. If yes, do step 8 of the playbook after the data is loaded. Explain that it is read-only, sign-in happens at their bank, and the permission has to be renewed every 90 days.
2. **Do you have statements or documents from your investments?** If yes, they can upload the quarterly PDFs on the Investments page once the app is running (the parsers cover a few UK providers, listed in `src/core/parsers`; for any other provider, enter a single value below and tell them the layout can be added later). If no, a single value per account is enough.
3. **Do you have children, and what are their names, or would you rather not plan to that level of detail?** If they give names, the app makes categories for each child (clubs and tuition, uniform and kit, trips, clothes, going out, education fees). Tell them the names are stored only in their own private database and in category labels, and that first names or nicknames are fine. If they would rather not, record each child without a name: they share one general set called "Children ...". If no children, leave `children` empty.

## About the household
- How many adults share these finances (1 or 2)? Their first names, or nicknames, are used only to label the tax-set-aside categories ("Tax - Alex 30-31"). A name is optional. (`adults`)
- Roughly how many years should the forecast look ahead? Default 40. (`assumptions.years`)

## Spending
The app starts from a standard set of categories with only two kinds of day-to-day spending:

- **Essential**: bills, insurance, car and house running costs, health, holidays, gifts, tax set aside, and anything you plan and save for. Savings-style categories sit here.
- **Discretionary**: groceries, eating out, subscriptions, leisure and everything else you choose to spend on.

Big one-off items (a car, a house project, school fees) go under **Capital** and are left out of day-to-day totals.

Ask for a typical **monthly** amount for each of the two kinds (`budgets.essentialMonthlyPounds`, `budgets.discretionaryMonthlyPounds`). Suggest looking at a few bank statements or card bills if they are unsure, and remind them that one-off items go in "One-off items" below, not here. Read the standard category list in `tools/setup/profile.ts` (the `ESSENTIAL`, `DISCRETIONARY` and `CAPITAL` lists) to them in groups, and ask whether to add any (`extraCategories`) or leave any out (`dropCategories`, by label).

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
Already asked at the start. Their answer decides whether step 8 of the playbook happens.
