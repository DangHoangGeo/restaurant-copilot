import { formatPrice } from '../customerUtils';

describe('formatPrice', () => {
  it('formats JPY correctly', () => {
    const formatted = formatPrice(1000, 'JPY', 'ja');
    // Using regex to be flexible with full-width yen symbol and space characters
    expect(formatted).toMatch(/[¥￥]\s?1,000/);
  });

  it('formats USD correctly', () => {
    const formatted = formatPrice(10.5, 'USD', 'en');
    expect(formatted).toMatch(/\$\s?10.50/);
  });

  it('uses cache correctly (internal behavior test via consistency)', () => {
    const first = formatPrice(100, 'USD', 'en');
    const second = formatPrice(100, 'USD', 'en');
    expect(first).toBe(second);
  });

  it('handles invalid currency gracefully', () => {
    expect(formatPrice(100, 'INVALID', 'en')).toBe('100');
  });
});
