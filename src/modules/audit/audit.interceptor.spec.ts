import { firstValueFrom, of, throwError } from 'rxjs';
import { AuditInterceptor } from './audit.interceptor';

const ORDER_ID = '550e8400-e29b-41d4-a716-446655440000';

function makeContext(request: Record<string, unknown>, statusCode = 200) {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => ({ statusCode }),
    }),
  } as any;
}

function makeInterceptor() {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  return { audit, interceptor: new AuditInterceptor(audit as any) };
}

describe('AuditInterceptor', () => {
  it('ignores safe methods', async () => {
    const { audit, interceptor } = makeInterceptor();
    await firstValueFrom(
      interceptor.intercept(
        makeContext({ method: 'GET', originalUrl: '/orders' }),
        { handle: () => of([]) },
      ),
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('records who performed a successful mutation', async () => {
    const { audit, interceptor } = makeInterceptor();
    const request = {
      method: 'DELETE',
      originalUrl: `/orders/${ORDER_ID}?force=true`,
      ip: '1.2.3.4',
      headers: {},
      query: { force: 'true' },
      user: {
        id: 'u1',
        firstName: 'مریم',
        lastName: 'احمدی',
        phone: '09120000000',
        role: 'admin',
      },
    };

    await firstValueFrom(
      interceptor.intercept(makeContext(request, 200), {
        handle: () => of({ id: ORDER_ID }),
      }),
    );

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        userName: 'مریم احمدی',
        userRole: 'admin',
        method: 'DELETE',
        path: `/orders/${ORDER_ID}`,
        action: 'DELETE',
        resource: 'orders',
        resourceId: ORDER_ID,
        statusCode: 200,
        ip: '1.2.3.4',
      }),
    );
  });

  it('derives named actions from the last path segment', async () => {
    const { audit, interceptor } = makeInterceptor();

    await firstValueFrom(
      interceptor.intercept(
        makeContext({
          method: 'POST',
          originalUrl: `/orders/${ORDER_ID}/cancel`,
          headers: {},
          query: {},
        }),
        { handle: () => of({}) },
      ),
    );

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'CANCEL', resource: 'orders' }),
    );
  });

  it('records failed mutations with the error status', async () => {
    const { audit, interceptor } = makeInterceptor();
    const error = Object.assign(new Error('سفارش یافت نشد'), { status: 404 });

    await expect(
      firstValueFrom(
        interceptor.intercept(
          makeContext({
            method: 'DELETE',
            originalUrl: `/orders/${ORDER_ID}`,
            headers: {},
            query: {},
          }),
          { handle: () => throwError(() => error) },
        ),
      ),
    ).rejects.toThrow('سفارش یافت نشد');

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DELETE',
        statusCode: 404,
        errorMessage: 'سفارش یافت نشد',
      }),
    );
  });

  it('redacts secrets and uses the login response user', async () => {
    const { audit, interceptor } = makeInterceptor();

    await firstValueFrom(
      interceptor.intercept(
        makeContext(
          {
            method: 'POST',
            originalUrl: '/auth/login',
            headers: {},
            query: {},
            body: { phone: '09120000000', password: 'secret' },
          },
          201,
        ),
        {
          handle: () =>
            of({
              accessToken: 'token',
              user: { id: 'u2', firstName: 'علی', role: 'admin' },
            }),
        },
      ),
    );

    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u2',
        action: 'LOGIN',
        statusCode: 201,
        details: {
          body: { phone: '09120000000', password: '[redacted]' },
        },
      }),
    );
  });
});
