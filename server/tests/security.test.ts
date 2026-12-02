/**
 * Request-level checks that run before any database query, so they work
 * without MongoDB: health check, auth guard, input validation and sanitizing.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('API guards (no database needed)', () => {
  it('responds to the health check', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('rejects protected routes without a token', async () => {
    const res = await request(app).get('/api/employees');
    expect(res.status).toBe(401);
    expect(res.body.message).toBeTruthy();
  });

  it('rejects an invalid or tampered token', async () => {
    const res = await request(app).get('/api/dashboard').set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });

  it('validates login input', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'email' }), expect.objectContaining({ field: 'password' })]),
    );
  });

  it('strips MongoDB operators from the body (NoSQL injection)', async () => {
    // { "$ne": null } is removed, so the email becomes an empty object and fails validation
    // instead of matching every user.
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('rejects refresh without a cookie', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(401);
  });

  it('sets security headers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
