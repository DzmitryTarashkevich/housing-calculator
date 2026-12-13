import { describe, it, expect } from 'vitest';
import { createTestInput, TEST_INPUT, runFixture as runSimulation } from './testInput';

describe('runSimulation', () => {
  it('should return results for all enabled scenarios', () => {
    const input = createTestInput();
    const result = runSimulation(input);

    expect(result.scenarios.mortgage).toBeDefined();
    expect(result.scenarios.rent).toBeDefined();
    expect(result.scenarios.cash).toBeDefined();
    expect(result.metrics.finalNetWorth.mortgage).toBeGreaterThan(0);
    expect(result.metrics.finalNetWorth.rent).toBeGreaterThan(0);
  });

  it('should calculate net worth correctly with zero inflation', () => {
    const input = createTestInput({
      macro: {
        cpiAnnual: 0,
        homeAppreciationAnnual: 0,
        investmentReturnAnnualPreTax: 0.06,
        taxDragTurnoverPct: 0,
      },
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2500,
        rentInflationAnnual: 0,
      },
    });
    const result = runSimulation(input);

    expect(result.scenarios.mortgage?.netWorth[0]).toBeDefined();
    expect(result.scenarios.rent?.netWorth[0]).toBeDefined();
    
    // Net worth should grow over time due to investments
    const mortgageNW = result.scenarios.mortgage!.netWorth;
    expect(mortgageNW[mortgageNW.length - 1]).toBeGreaterThan(mortgageNW[0]);
  });

  it('should handle mortgage payoff correctly', () => {
    const input = createTestInput({
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageTermYears: 5,
        extraMonthlyPrincipal: 500,
      },
      horizonYears: 10,
    });
    const result = runSimulation(input);

    const mortgageSeries = result.scenarios.mortgage!;
    
    // Find when mortgage is paid off
    let payoffMonth = -1;
    for (let i = 0; i < mortgageSeries.mortgageBalance.length; i++) {
      if (mortgageSeries.mortgageBalance[i] === 0 && mortgageSeries.mortgageBalance[i - 1] > 0) {
        payoffMonth = i;
        break;
      }
    }

    expect(payoffMonth).toBeGreaterThan(0);
    
    // Cash flow after payoff should be lower (no PMT, no extra principal)
    const cfBeforePayoff = mortgageSeries.cashFlow[payoffMonth - 1];
    const cfAfterPayoff = mortgageSeries.cashFlow[payoffMonth + 12]; // One year after

    expect(cfAfterPayoff).toBeLessThan(cfBeforePayoff);
  });

  it('should calculate crossover points', () => {
    const input = createTestInput({
      macro: {
        ...TEST_INPUT.macro,
        investmentReturnAnnualPreTax: 0.10, // High return favors rent
      },
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageRateNominal: 0.06,
      },
    });
    const result = runSimulation(input);

    // Crossovers array should exist
    expect(result.metrics.crossovers).toBeDefined();
    expect(Array.isArray(result.metrics.crossovers)).toBe(true);
  });

  it('should handle insufficient savings for cash purchase', () => {
    const input = createTestInput({
      user: {
        monthlyNetIncome: 10000,
        initialSavings: 50000, // Not enough for 500k property
        investmentDisciplineRent: 1,
        investmentDisciplineMortgage: 1,
        investmentDisciplineCash: 1,
      },
    });
    const result = runSimulation(input);

    // Cash scenario should not be available
    expect(result.scenarios.cash).toBeUndefined();
  });

  it('should accumulate sunk costs correctly', () => {
    const input = createTestInput();
    const result = runSimulation(input);

    // Sunk costs should be monotonically increasing
    const rentSunk = result.scenarios.rent!.sunkCosts;
    for (let i = 1; i < rentSunk.length; i++) {
      expect(rentSunk[i]).toBeGreaterThanOrEqual(rentSunk[i - 1]);
    }

    // Final sunk costs should be positive
    expect(rentSunk[rentSunk.length - 1]).toBeGreaterThan(0);
  });

  it('should invest surplus when budget base is higher than scenario cost', () => {
    const input = createTestInput({
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2000, // Lower rent means more to invest
      },
    });
    const result = runSimulation(input);

    // Rent scenario should have investment contributions
    const rentContributions = result.scenarios.rent!.investContribution;
    const hasContributions = rentContributions.some((c) => c > 0);
    expect(hasContributions).toBe(true);
  });

  it('should respect investment discipline settings', () => {
    const inputFullDiscipline = createTestInput({
      user: {
        monthlyNetIncome: 10000,
        initialSavings: 200000,
        investmentDisciplineRent: 1,
        investmentDisciplineMortgage: 1,
        investmentDisciplineCash: 1,
      },
    });
    const inputHalfDiscipline = createTestInput({
      user: {
        monthlyNetIncome: 10000,
        initialSavings: 200000,
        investmentDisciplineRent: 0.5,
        investmentDisciplineMortgage: 1,
        investmentDisciplineCash: 1,
      },
    });

    const resultFull = runSimulation(inputFullDiscipline);
    const resultHalf = runSimulation(inputHalfDiscipline);

    // Half discipline should result in lower final portfolio value for rent
    const fullPortfolio = resultFull.scenarios.rent!.portfolioValue;
    const halfPortfolio = resultHalf.scenarios.rent!.portfolioValue;

    expect(halfPortfolio[halfPortfolio.length - 1]).toBeLessThan(
      fullPortfolio[fullPortfolio.length - 1]
    );
  });

  // --- New Tests for Logic Improvements ---

  it('withdraws the full deficit until rent would require borrowing', () => {
    // Create a scenario where rent grows very high
    const input = createTestInput({
      user: {
         monthlyNetIncome: 5000,
         initialSavings: 10000,
         investmentDisciplineRent: 1,
         investmentDisciplineMortgage: 1,
         investmentDisciplineCash: 1,
         maxHousingBudget: 3000
      },
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2900,
        rentInflationAnnual: 0.5, // Huge inflation to force deficit quickly
      },
      horizonYears: 5
    });

    const result = runSimulation(input);
    const rentSeries = result.scenarios.rent!;
    
    expect(rentSeries.investContribution[12]).toBe(90);
    expect(rentSeries.investContribution[13]).toBe(-1360);
    expect(Math.min(...rentSeries.portfolioValue)).toBeGreaterThanOrEqual(0);
    expect(rentSeries.portfolioValue[16]).toBeCloseTo(129.83, 2);
    expect(result.availability.rent).toMatchObject({ status: 'shortfall', month: 17, missing: 1229.64 });
    expect(result.metrics.finalNetWorth.rent).toBeUndefined();
  });

  it('should update rent annually (step function)', () => {
    const input = createTestInput({
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2000,
        rentInflationAnnual: 0.1, // 10%
      },
      horizonYears: 3
    });
    const result = runSimulation(input);
    const rentSeries = result.scenarios.rent!;

    // Renter insurance stays at 10 per month.
    for (let t = 1; t <= 36; t++) {
      expect(rentSeries.cashFlow[t]).toBeCloseTo(t <= 12 ? 2010 : t <= 24 ? 2210 : 2430, 2);
    }
  });

  it('should apply capital gains tax on early sale', () => {
    const input = createTestInput({
      tax: {
        ...TEST_INPUT.tax,
        capitalGainsTaxRate: 0.19,
        capitalGainsExemptionAfterYears: 5
      },
      macro: {
        ...TEST_INPUT.macro,
        homeAppreciationAnnual: 0.1 // High appreciation to ensure gain
      },
      horizonYears: 10
    });
    
    const result = runSimulation(input);
    const cashSeries = result.scenarios.cash!;
    
    // Check Equity at year 4 (48 months)
    const t4 = 48;
    const homeValue4 = cashSeries.homeValue[t4];
    const equity4 = cashSeries.equity[t4];
    const expectedEquityNoTax4 = homeValue4 * (1 - input.property.sellClosingCostsPct);
    
    // Should be less than no-tax equity because of 19% tax on gain
    expect(equity4).toBeLessThan(expectedEquityNoTax4);

    // Check Equity at year 6 (72 months) - Exemption applies
    const t6 = 72;
    const homeValue6 = cashSeries.homeValue[t6];
    const equity6 = cashSeries.equity[t6];
    const expectedEquityNoTax6 = homeValue6 * (1 - input.property.sellClosingCostsPct);
    
    // Should be equal (ignoring float precision)
    expect(equity6).toBeCloseTo(expectedEquityNoTax6, 0);
  });

  it('should handle mortgage introductory rate', () => {
    const input = createTestInput({
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageRateNominal: 0.08, // High normal rate
        introductoryRate: 0.02,    // Low intro rate
        introductoryTermYears: 5,
        mortgageTermYears: 20
      },
      horizonYears: 10
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // Check payment during intro period (e.g. month 12)
    const pmtIntro = mortgageSeries.cashFlow[12];
    
    // Check payment after intro period (e.g. month 72 - year 6)
    const pmtNormal = mortgageSeries.cashFlow[72];

    expect(pmtNormal).toBeGreaterThan(pmtIntro);
  });

  // --- New Tests for PMI, CPI, Linear Payment, Tax Deduction ---

  it('should calculate PMI when enabled and LTV > threshold', () => {
    const input = createTestInput({
      mortgage: {
        ...TEST_INPUT.mortgage,
        downPaymentPct: 0.10, // Low down payment = high LTV
        pmiEnabled: true,
        pmiRateAnnual: 0.01, // 1%
        pmiCancelLtvThreshold: 0.80,
      },
      horizonYears: 15
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // PMI should be paid early on
    const pmiMonth1 = mortgageSeries.breakdown[1].pmiPaid;
    expect(pmiMonth1).toBeGreaterThan(0);

    // PMI should eventually stop when LTV drops below 80%
    // Find first month where PMI = 0 after being > 0
    let pmiStoppedMonth = -1;
    for (let t = 1; t < mortgageSeries.breakdown.length; t++) {
      if (mortgageSeries.breakdown[t].pmiPaid === 0 && mortgageSeries.breakdown[t - 1].pmiPaid > 0) {
        pmiStoppedMonth = t;
        break;
      }
    }
    
    expect(pmiStoppedMonth).toBeGreaterThan(0);
    
    // At that point, LTV should be <= 80%
    const ltvAtStop = mortgageSeries.mortgageBalance[pmiStoppedMonth] / mortgageSeries.homeValue[pmiStoppedMonth];
    expect(ltvAtStop).toBeLessThanOrEqual(0.80);
  });

  it('should apply CPI inflation to ownership costs', () => {
    const input = createTestInput({
      macro: {
        ...TEST_INPUT.macro,
        cpiAnnual: 0.10, // High CPI for visibility
        homeAppreciationAnnual: 0,
      },
      horizonYears: 5
    });

    const result = runSimulation(input);
    const cashSeries = result.scenarios.cash!;

    // Property tax should increase year over year
    const taxYear0 = cashSeries.breakdown[1].propertyTax;
    const taxYear1 = cashSeries.breakdown[13].propertyTax; // Month 13 = year 1 (after first inflation step)
    const taxYear2 = cashSeries.breakdown[25].propertyTax; // Month 25 = year 2

    // Year 1 tax should be ~10% higher than year 0
    expect(taxYear1 / taxYear0).toBeCloseTo(1.1, 1);
    // Year 2 tax should be ~21% higher than year 0 (1.1^2)
    expect(taxYear2 / taxYear0).toBeCloseTo(1.21, 1);
  });

  it('should calculate linear (differentiated) mortgage payment', () => {
    const input = createTestInput({
      mortgage: {
        ...TEST_INPUT.mortgage,
        paymentType: 'linear',
        mortgageTermYears: 10,
        mortgageRateNominal: 0.06,
      },
      horizonYears: 10
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // Linear payment: principal is fixed, interest decreases
    const principalMonth1 = mortgageSeries.breakdown[1].principalPaid;
    const principalMonth50 = mortgageSeries.breakdown[50].principalPaid;
    
    // Principal should be roughly constant
    expect(principalMonth50).toBeCloseTo(principalMonth1, 0);

    // Interest should decrease
    const interestMonth1 = mortgageSeries.breakdown[1].interestPaid;
    const interestMonth50 = mortgageSeries.breakdown[50].interestPaid;
    
    expect(interestMonth50).toBeLessThan(interestMonth1);

    // Total payment (principal + interest) should decrease
    const paymentMonth1 = mortgageSeries.breakdown[1].mortgagePayment;
    const paymentMonth50 = mortgageSeries.breakdown[50].mortgagePayment;
    
    expect(paymentMonth50).toBeLessThan(paymentMonth1);
  });

  it('should apply mortgage interest tax deduction', () => {
    const input = createTestInput({
      tax: {
        ...TEST_INPUT.tax,
        mortgageInterestDeductionEnabled: true,
        mortgageInterestDeductionRate: 0.20, // 20% deduction
        mortgageInterestDeductionCapYear: undefined, // No cap
      },
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageRateNominal: 0.06,
      },
      horizonYears: 5
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // Check deduction at end of year 1 (month 12)
    const deductionYear1 = mortgageSeries.breakdown[12].interestDeduction;
    expect(deductionYear1).toBeGreaterThan(0);

    // Deduction should be ~20% of yearly interest paid
    let yearlyInterest = 0;
    for (let t = 1; t <= 12; t++) {
      yearlyInterest += mortgageSeries.breakdown[t].interestPaid;
    }
    expect(deductionYear1).toBeCloseTo(yearlyInterest * 0.20, 0);

    // Compare with scenario without deduction
    const inputNoDeduction = createTestInput({
      tax: {
        ...TEST_INPUT.tax,
        mortgageInterestDeductionEnabled: false,
      },
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageRateNominal: 0.06,
      },
      horizonYears: 5
    });
    const resultNoDeduction = runSimulation(inputNoDeduction);
    
    // Portfolio should be higher with deduction
    const portfolioWithDeduction = mortgageSeries.portfolioValue[60];
    const portfolioNoDeduction = resultNoDeduction.scenarios.mortgage!.portfolioValue[60];
    
    expect(portfolioWithDeduction).toBeGreaterThan(portfolioNoDeduction);
  });

  it('should respect mortgage interest deduction cap', () => {
    const input = createTestInput({
      tax: {
        ...TEST_INPUT.tax,
        mortgageInterestDeductionEnabled: true,
        mortgageInterestDeductionRate: 0.20,
        mortgageInterestDeductionCapYear: 1000, // Low cap for testing
      },
      mortgage: {
        ...TEST_INPUT.mortgage,
        mortgageRateNominal: 0.10, // High rate = lots of interest
      },
      horizonYears: 2
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // Deduction should be capped at 20% of 1000 = 200
    const deductionYear1 = mortgageSeries.breakdown[12].interestDeduction;
    expect(deductionYear1).toBeLessThanOrEqual(1000 * 0.20 + 1); // +1 for float tolerance
  });

  // --- Move-in Delay Tests ---

  it('should pay rent during move-in delay for mortgage scenario', () => {
    const input = createTestInput({
      property: {
        ...TEST_INPUT.property,
        propertyPrice: 500000,
        sizeSqm: 50,
        moveInDelayMonths: 6, // 6 months delay
      },
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 3000,
      },
      horizonYears: 5
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // During delay (months 1-6), rent should be paid
    for (let t = 1; t <= 6; t++) {
      expect(mortgageSeries.breakdown[t].rentPaid).toBe(3000);
    }

    // After delay (month 7+), no rent should be paid
    expect(mortgageSeries.breakdown[7].rentPaid).toBe(0);
    expect(mortgageSeries.breakdown[12].rentPaid).toBe(0);
  });

  it('should defer HOA and maintenance until after move-in', () => {
    const input = createTestInput({
      property: {
        ...TEST_INPUT.property,
        propertyPrice: 500000,
        sizeSqm: 50,
        hoaMonthly: 500,
        moveInDelayMonths: 3, // 3 months delay
      },
      horizonYears: 2
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // During delay (months 1-3), HOA and maintenance should be 0
    for (let t = 1; t <= 3; t++) {
      expect(mortgageSeries.breakdown[t].hoa).toBe(0);
      expect(mortgageSeries.breakdown[t].maintenanceCost).toBe(0);
    }

    // After delay (month 4+), HOA and maintenance should be applied
    expect(mortgageSeries.breakdown[4].hoa).toBeGreaterThan(0);
  });

  it('should not apply owner insurance in cash scenario', () => {
    const input = createTestInput({
      mortgage: {
        ...TEST_INPUT.mortgage,
        ownerInsuranceYear: 500, // Insurance set for mortgage
      },
      horizonYears: 2
    });

    const result = runSimulation(input);
    const cashSeries = result.scenarios.cash!;
    const mortgageSeries = result.scenarios.mortgage!;

    // Cash scenario should have 0 insurance
    expect(cashSeries.breakdown[1].insurance).toBe(0);
    expect(cashSeries.breakdown[12].insurance).toBe(0);

    // Mortgage scenario should have insurance
    expect(mortgageSeries.breakdown[1].insurance).toBeGreaterThan(0);
  });

  it('should pay rent during move-in delay for cash scenario', () => {
    const input = createTestInput({
      property: {
        ...TEST_INPUT.property,
        propertyPrice: 500000,
        sizeSqm: 50,
        moveInDelayMonths: 4, // 4 months delay
      },
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2500,
      },
      horizonYears: 3
    });

    const result = runSimulation(input);
    const cashSeries = result.scenarios.cash!;

    // During delay (months 1-4), rent should be paid
    for (let t = 1; t <= 4; t++) {
      expect(cashSeries.breakdown[t].rentPaid).toBe(2500);
    }

    // After delay (month 5+), no rent should be paid
    expect(cashSeries.breakdown[5].rentPaid).toBe(0);
  });

  it('should include rent in sunk costs during move-in delay', () => {
    const input = createTestInput({
      property: {
        ...TEST_INPUT.property,
        propertyPrice: 500000,
        sizeSqm: 50,
        moveInDelayMonths: 6,
      },
      rent: {
        ...TEST_INPUT.rent,
        initialMonthlyRent: 2000,
      },
      horizonYears: 2
    });

    const result = runSimulation(input);
    const mortgageSeries = result.scenarios.mortgage!;

    // Sunk costs after 6 months should include rent payments
    const sunkAt6 = mortgageSeries.sunkCosts[6];
    
    // Calculate expected rent sunk (6 months * 2000 = 12000)
    let rentSunk = 0;
    for (let t = 1; t <= 6; t++) {
      rentSunk += mortgageSeries.breakdown[t].rentPaid;
    }
    expect(rentSunk).toBe(12000);

    // Rent should be included in the total sunk costs
    expect(sunkAt6).toBeGreaterThan(rentSunk);
  });
});
