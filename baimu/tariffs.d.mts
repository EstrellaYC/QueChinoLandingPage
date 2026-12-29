type Tariff = {
  currency: 'mxn' | 'usd';
  plans: Record<1 | 4 | 8 | 12, number>;
  lessonMinutes: number;
  mentoring: number;
  groups: Record<8 | 16, number>;
};

export const tariffs: Record<'mx' | 'intl', Tariff>;
export const marketFor: (subject: string, market: string, lang: string) => keyof typeof tariffs;
