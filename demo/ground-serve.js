// Runs one proving-ground app: APP=pinboard PORT=8082 node demo/ground-serve.js
import { GROUND } from './ground.js';
const { APP, PORT, CODE = 'demo', LEAKY = '1' } = process.env,
  g = GROUND[APP];
if (!g) {
  console.error(`APP must be one of ${Object.keys(GROUND).join(', ')}`);
  process.exit(1);
}
g.make({ code: CODE, leaky: LEAKY === '1' }).listen(PORT ?? g.port, () => console.log(`${APP} on ${PORT ?? g.port}`));
