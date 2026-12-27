// What an app is built on, from the marks it leaves in its own answers. Code, not a guess: no mark, no name.
const MARKS = [
  ['Supabase', /\.supabase\.(co|in)\b|\bsb-[a-z0-9]+-auth-token/i],
  ['Firebase', /firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|firebaseio\.com/i],
  ['Next.js', /\/_next\/|x-powered-by: next\.js|__next_f|__NEXT_DATA__/i],
  ['Django', /csrfmiddlewaretoken|\bcsrftoken=/],
  ['Rails', /name="authenticity_token"|x-runtime: [\d.]+|csrf-param/],
  ['Laravel', /laravel_session=|laravel-session=/i],
  ['Express', /x-powered-by: express/i],
];
export const stackIn = text => MARKS.find(([, mark]) => mark.test(text))?.[0] ?? null;
