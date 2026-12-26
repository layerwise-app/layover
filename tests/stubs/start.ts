export const createIsomorphicFn = () => ({
  server: <T>(run: T) => ({ client: () => run })
});
export const getRequestUrl = () => new URL('http://localhost/');
