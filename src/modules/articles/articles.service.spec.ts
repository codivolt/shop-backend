import { ArticlesService } from './articles.service';

describe('ArticlesService', () => {
  const articlesRepository: any = {
    findOne: jest.fn(),
    findAndCount: jest.fn(),
    create: jest.fn((value) => value),
    merge: jest.fn((target: any, source: any) => Object.assign(target, source)),
    save: jest.fn((value) => Promise.resolve(value)),
    delete: jest.fn(),
    increment: jest.fn(),
  };
  const service = new ArticlesService(articlesRepository);

  beforeEach(() => jest.clearAllMocks());

  it('findOne returns the article when found', async () => {
    const article = { id: 'a1', title: 'عنوان' };
    articlesRepository.findOne.mockResolvedValue(article);
    await expect(service.findOne('a1')).resolves.toEqual(article);
  });

  it('findOne throws when not found', async () => {
    articlesRepository.findOne.mockResolvedValue(null);
    await expect(service.findOne('x')).rejects.toBeTruthy();
  });

  it('create slugifies the title and saves a draft by default', async () => {
    articlesRepository.findOne.mockResolvedValue(null);
    const article = await service.create({
      title: 'راهنمای انتخاب کاغذ',
      content: 'متن',
    });
    expect(article.slug).toBe('راهنمای-انتخاب-کاغذ');
    expect(article.status).toBe('draft');
    expect(article.publishedAt).toBeNull();
    expect(articlesRepository.save).toHaveBeenCalled();
  });

  it('create sets publishedAt when status is published', async () => {
    articlesRepository.findOne.mockResolvedValue(null);
    const article = await service.create({
      title: 'عنوان',
      content: 'متن',
      status: 'published',
    } as any);
    expect(article.publishedAt).toBeInstanceOf(Date);
  });

  it('create throws when slug already exists', async () => {
    articlesRepository.findOne.mockResolvedValue({ id: 'other' });
    await expect(
      service.create({ title: 'عنوان', content: 'متن' } as any),
    ).rejects.toBeTruthy();
  });

  it('findAll returns a paginated response', async () => {
    const article = { id: 'a1', title: 'عنوان' };
    articlesRepository.findAndCount.mockResolvedValue([[article], 1]);
    const result = await service.findAll({ page: 1, limit: 10 });
    expect(result.data).toEqual([article]);
    expect(result.total).toBe(1);
  });

  it('findPublished only queries published articles', async () => {
    articlesRepository.findAndCount.mockResolvedValue([[], 0]);
    await service.findPublished({ page: 1, limit: 10 });
    const where = articlesRepository.findAndCount.mock.calls[0][0].where;
    expect(where.status).toBe('published');
  });

  it('findBySlug throws when the article is missing or not published', async () => {
    articlesRepository.findOne.mockResolvedValue(null);
    await expect(service.findBySlug('x')).rejects.toBeTruthy();
  });

  it('update sets publishedAt when publishing a draft', async () => {
    const article: any = {
      id: 'a1',
      title: 'عنوان',
      status: 'draft',
      publishedAt: null,
    };
    articlesRepository.findOne.mockResolvedValue(article);
    const updated = await service.update('a1', { status: 'published' } as any);
    expect(updated.publishedAt).toBeInstanceOf(Date);
  });

  it('update clears publishedAt when reverting to draft', async () => {
    const article: any = {
      id: 'a1',
      title: 'عنوان',
      status: 'published',
      publishedAt: new Date(),
    };
    articlesRepository.findOne.mockResolvedValue(article);
    const updated = await service.update('a1', { status: 'draft' } as any);
    expect(updated.publishedAt).toBeNull();
  });

  it('remove throws when the article does not exist', async () => {
    articlesRepository.findOne.mockResolvedValue(null);
    await expect(service.remove('x')).rejects.toBeTruthy();
  });

  it('incrementView increments the counter', async () => {
    await service.incrementView('a1');
    expect(articlesRepository.increment).toHaveBeenCalledWith(
      { id: 'a1' },
      'viewCount',
      1,
    );
  });
});
