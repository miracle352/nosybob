import { diary } from './diary.js';
const { PORT = 8080, CODE = 'demo', LEAKY = '1' } = process.env;
diary({ code: CODE, leaky: LEAKY === '1' }).listen(PORT, () =>
  console.log(`Dear Diary on ${PORT}, ${LEAKY === '1' ? 'leaky' : 'fixed'}`),
);
