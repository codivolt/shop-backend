import { DataSource } from 'typeorm';
import { setupE2E, teardownE2E, getTestRequest } from '../setup/e2e.setup';
import { createTestSuperAdmin } from '../utils/test-factories';
import { User } from '../../src/modules/users/users.entity';
import { AuthService } from '../../src/modules/auth/auth.service';

let request: ReturnType<typeof getTestRequest>;
let adminToken: string;
let userToken: string;

describe('Dashboard E2E Tests', () => {
  beforeAll(async () => {
    const { request: req, moduleRef } = await setupE2E();
    request = req;

    const dataSource = moduleRef.get(DataSource);
    const admin = createTestSuperAdmin();
    const savedAdmin = await dataSource.getRepository(User).save(admin);
    const authService = moduleRef.get(AuthService);
    adminToken = (await authService.generateToken(savedAdmin)).access_token;

    const userRegister = await request.post('/api/auth/register').send({
      email: 'dashboard-user@example.com',
      password: 'password123',
      firstName: 'Dash',
      lastName: 'User',
      phone: '09121234567',
    });
    userToken = userRegister.body.access_token;
  });

  afterAll(async () => {
    await teardownE2E();
  });

  describe('GET /api/dashboard/stats', () => {
    it('returns dashboard stats for an admin', async () => {
      const response = await request
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ from: '2024-01-01', to: '2024-01-31' })
        .expect(200);

      expect(response.body).toHaveProperty('range');
      expect(response.body).toHaveProperty('summary');
      expect(response.body.summary).toHaveProperty('totalOrders');
      expect(response.body.summary).toHaveProperty('totalRevenue');
      expect(Array.isArray(response.body.bestSellingProducts)).toBe(true);
      expect(Array.isArray(response.body.salesOverTime)).toBe(true);
      expect(Array.isArray(response.body.statusBreakdown)).toBe(true);
    });

    it('rejects requests without a token', async () => {
      await request.get('/api/dashboard/stats').expect(401);
    });

    it('rejects non-admin users', async () => {
      await request
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('rejects an invalid date range', async () => {
      await request
        .get('/api/dashboard/stats')
        .set('Authorization', `Bearer ${adminToken}`)
        .query({ from: '2024-02-01', to: '2024-01-01' })
        .expect(400);
    });
  });
});
