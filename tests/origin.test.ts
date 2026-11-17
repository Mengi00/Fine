import { describe, expect, it } from 'vitest';
import { needsOriginCheck, sameOrigin } from '../src/lib/origin';

const h = (o: Partial<Parameters<typeof sameOrigin>[0]>) => ({ origin: null, referer: null, host: 'demofine.whynotdigital.cl', forwardedHost: null, ...o });

describe('origen (CSRF)', () => {
  it('acepta el mismo host aunque el protocolo difiera (proxy https -> http)', () => {
    expect(sameOrigin(h({ origin: 'https://demofine.whynotdigital.cl' }))).toBe(true);
    expect(sameOrigin(h({ referer: 'https://demofine.whynotdigital.cl/admin/login' }))).toBe(true);
    expect(sameOrigin(h({ origin: 'https://x.test', forwardedHost: 'x.test, otro' , host: 'interno:4321' }))).toBe(true);
  });
  it('rechaza otro sitio, puerto distinto, host parecido y falta de origen', () => {
    expect(sameOrigin(h({ origin: 'https://malo.example' }))).toBe(false);
    expect(sameOrigin(h({ origin: 'https://demofine.whynotdigital.cl:8443' }))).toBe(false);
    expect(sameOrigin(h({ origin: 'https://demofine.whynotdigital.cl.malo.example' }))).toBe(false);
    expect(sameOrigin(h({}))).toBe(false);
    expect(sameOrigin(h({ origin: 'null' }))).toBe(false);
  });
  it('solo exige la comprobación en métodos que modifican', () => {
    expect(needsOriginCheck('POST')).toBe(true);
    expect(needsOriginCheck('delete')).toBe(true);
    expect(needsOriginCheck('GET')).toBe(false);
  });
});
