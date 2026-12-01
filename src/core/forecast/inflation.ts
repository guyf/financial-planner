// UK CPI annual averages, percent (Office for National Statistics). Add each new year here.
export const UK_CPI: Readonly<Record<number, number>> = {
  2001: 1.2, 2002: 1.3, 2003: 1.4, 2004: 1.3, 2005: 2.1,
  2006: 2.3, 2007: 2.3, 2008: 3.6, 2009: 2.2, 2010: 3.3,
  2011: 4.5, 2012: 2.8, 2013: 2.6, 2014: 1.5, 2015: 0.0,
  2016: 0.7, 2017: 2.7, 2018: 2.5, 2019: 1.8, 2020: 0.9,
  2021: 2.6, 2022: 9.1, 2023: 7.3, 2024: 2.5, 2025: 2.8,
}
export const CPI_LATEST_YEAR = 2025

export const DEFAULT_INFLATION_LOOKBACK = 10
export const MIN_INFLATION_LOOKBACK = 5
export const MAX_INFLATION_LOOKBACK = 25

export function clampLookback(years: number): number {
  return Math.round(Math.min(MAX_INFLATION_LOOKBACK, Math.max(MIN_INFLATION_LOOKBACK, years)))
}

/** Average CPI over the last `lookbackYears` years in the table, to one decimal place. */
export function historicInflationAvg(lookbackYears: number): number {
  let sum = 0
  let count = 0
  for (let year = CPI_LATEST_YEAR - lookbackYears + 1; year <= CPI_LATEST_YEAR; year++) {
    const rate = UK_CPI[year]
    if (rate !== undefined) {
      sum += rate
      count++
    }
  }
  return count > 0 ? Math.round((sum / count) * 10) / 10 : 3.0
}
