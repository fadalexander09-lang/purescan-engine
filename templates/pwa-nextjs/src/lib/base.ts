export const staticDemo = process.env.NEXT_PUBLIC_STATIC_DEMO === 'true';
export const basePath = staticDemo ? '/purescan-engine' : '';
