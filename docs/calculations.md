# Calculations

All calculations are in `src/core`. They take plain data and today's date as inputs, and read nothing else.

## Forecast (`src/core/forecast`)

Money is in pounds and stays in floating point until each yearly figure is rounded for display.

Each year, in order:

1. Every pot grows at the same rate. Capital gains tax is due on GIA growth above the allowance, whether or not anything is drawn.
2. GIA money moves into ISAs, then into Junior ISAs for each child still eligible.
3. The amount to fund is spending, less guaranteed income and events, plus tax on GIA gains and on guaranteed income.
4. If the SIPP has reached the trigger value, its tax-free pool is fixed.
5. The amount is drawn from, in order: cash; Junior ISAs (if used, spread over their draw years); the GIA for up to half; the bond; the rest of the GIA; the SIPP (tax-free pool, then taxed); and the ISA last.
6. Any surplus goes into the GIA.

The bond is tax free up to its yearly allowance. It is drawn above that if needed, and the excess is taxed after any unused income allowance. One tax rate is used for both capital gains and income.

Pensions, children, draw years and allowances are household data. Six scenarios move spending by 20%, and returns and inflation by half a point.

### Simplifications

- Tax allowances and the SIPP tax-free cap are single household figures, not per person.
- Anything still unfunded after the ISA is not carried forward.

## Spending (`src/core/spend`)

Money is whole pence.

- Credits reduce spending. Categories marked as excluded are left out of totals.
- A split keeps the bank's original row and adds a row per part. Spending counts the parts; balances count the original. Unsplitting deletes the parts, so the original counts in spending again.
- Year to date covers complete months only. January counts as one month.
- The top categories include the current part month, but their monthly average divides by complete months only. This overstates the average, and is due to be changed.

## Investments (`src/core/investments`)

Tax years run from 6 April to 5 April. Two measures of gain are used:

- **Tax year summary:** realised plus unrealised gains as reported on statements. Account returns chain the quarterly figures; total returns divide gain by opening value.
- **Performance:** closing value less opening value less net contributions, which is comparable across providers.

## Categorisation (`src/core/categorise`)

In order: fixed rules from the database; for Amazon charges, the items from matching shipments; otherwise what has been learned about the merchant, if a person chose it or the model was at least 0.9 sure; then the model, whose answer is limited to your categories. Below 0.85 confidence the choice is flagged to be checked, with other suggestions. If the model gives no usable answer, the account's uncategorised category is used. If the API itself fails, the run stops and the rest stay waiting.

