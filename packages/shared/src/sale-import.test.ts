import { describe, expect, it } from 'vitest';
import { validateSaleImportLine } from './sale-import';

const unit = {
  unitId: 'u1',
  unitFactor: 40,
  unitCostPrice: 2900,
  unitSellPrice: 3500,
};

describe('validateSaleImportLine', () => {
  it('uses the unit sell price when harga is blank', () => {
    expect(validateSaleImportLine(unit, '2', '')).toEqual({
      qtyBase: 80,
      unitPrice: 3500,
      errors: [],
    });
  });

  it('accepts a harga at or above the unit cost', () => {
    expect(validateSaleImportLine(unit, '1', '2900')).toEqual({
      qtyBase: 40,
      unitPrice: 2900,
      errors: [],
    });
  });

  it('rejects a harga below the unit cost', () => {
    const result = validateSaleImportLine(unit, '1', '2000');
    expect(result.errors).toEqual(['Harga satuan di bawah harga modal.']);
    expect(result.qtyBase).toBeNull();
    expect(result.unitPrice).toBeNull();
  });

  it('rejects a non-integer or negative harga', () => {
    expect(validateSaleImportLine(unit, '1', '10.5').errors).toEqual([
      'Harga satuan harus bilangan bulat, 0 atau lebih.',
    ]);
    expect(validateSaleImportLine(unit, '1', '-1').errors).toEqual([
      'Harga satuan harus bilangan bulat, 0 atau lebih.',
    ]);
  });

  it('rejects a zero, negative, blank, or non-integer qty', () => {
    for (const qty of ['0', '-1', '', '1.5', 'abc']) {
      expect(validateSaleImportLine(unit, qty, '').errors).toContain(
        'Qty harus bilangan bulat lebih dari 0.',
      );
    }
  });

  it('never computes qtyBase or unitPrice when the unit is unmatched', () => {
    const result = validateSaleImportLine(
      { unitId: null, unitFactor: null, unitCostPrice: null, unitSellPrice: null },
      '2',
      '',
    );
    expect(result).toEqual({ qtyBase: null, unitPrice: null, errors: [] });
  });

  it('accepts a harga of exactly 0 when the unit cost is 0', () => {
    expect(validateSaleImportLine({ ...unit, unitCostPrice: 0 }, '1', '0')).toEqual({
      qtyBase: 40,
      unitPrice: 0,
      errors: [],
    });
  });
});
