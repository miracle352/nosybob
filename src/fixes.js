// How to close each kind of leak, written for the stack the app is built on.
// These go into Pinecone once. The stack's name is matched by keyword, the leak by meaning.

// The four ways someone else's private thing gets out.
export const LEAKS = {
  link: "A signed-in person can open another person's private item by using its link or id.",
  door: "Someone who is logged out, with no account, can read a person's private item.",
  list: 'A list, feed or search result includes private items that belong to other people.',
  page: 'A private item is written into a web page that other people can open.',
};

const ANY = {
  link: 'Before sending an item, check on the server that it belongs to the person asking. If it does not, answer "not found".',
  door: 'This address answers anybody. Require a signed-in session on the server for it first, then check that the item belongs to that person.',
  list: 'The list is asking the database for everything. Filter it by the signed-in person on the server, not in the page.',
  page: 'The server puts the item in the page before checking who is looking. Check the owner first, and send "not found" to everyone else.',
};

const STACKS = {
  Supabase: {
    link: 'Turn on row level security for the table and add a select policy: using (auth.uid() = user_id). With it off, anyone holding the public key can ask for any row.',
    door: 'Turn on row level security and give the select policy "to authenticated". A table with it off answers people who are not signed in.',
    list: "Turn on row level security with using (auth.uid() = user_id). Then even a plain select() only returns that person's rows.",
  },
  Firebase: {
    link: 'In your Firestore rules: allow read: if request.auth != null && resource.data.uid == request.auth.uid;',
    door: 'Your Firestore rules let signed-out people read. Test mode does this. Require request.auth != null, then check the owner.',
    list: 'Rules are not filters. Add where("uid", "==", user.uid) to the query, and a rule that refuses any query without it.',
  },
  'Next.js': {
    link: 'In the route handler or page, load the session first and put the owner in the query: where: { id, userId: session.user.id }. Then call notFound() when nothing comes back.',
    door: 'Middleware alone is easy to miss. Check the session inside the route handler itself and answer 401 when there is none.',
    list: 'Add userId: session.user.id to the query in the server component or route handler. Filtering in the browser is too late, the data has already been sent.',
    page: 'The server component renders before anyone asks who is looking. Read the session at the top, compare the owner, and call notFound(). Check the page is not cached for everybody.',
  },
  Express: {
    link: 'Use the owner in the query instead of the id alone: findOne({ id: req.params.id, userId: req.user.id }), and res.sendStatus(404) when it is empty.',
    door: 'This route is missing your sign-in middleware. Put it on the whole router with router.use(requireLogin), so a new route cannot forget it.',
    list: 'Pass userId: req.user.id to the query that builds the list.',
  },
  Django: {
    link: 'Use get_object_or_404(Note, pk=pk, owner=request.user) instead of looking it up by pk alone.',
    door: 'Add @login_required to the view, or LoginRequiredMixin to the class, then filter by request.user.',
    list: 'Override get_queryset and return self.model.objects.filter(owner=self.request.user).',
    page: 'The view renders the object before checking the owner. Fetch it with owner=request.user so other people get a 404.',
  },
  Rails: {
    link: 'Look it up through the person: current_user.notes.find(params[:id]) instead of Note.find(params[:id]).',
    door: 'Add before_action :authenticate_user! to the controller. Check for a skip_before_action left over from testing.',
    list: 'Start the list from current_user.notes instead of Note.all.',
  },
  Laravel: {
    link: 'Look it up through the person: $request->user()->notes()->findOrFail($id), or add a policy and call $this->authorize("view", $note).',
    door: 'This route sits outside your auth group. Move it inside Route::middleware("auth")->group(...).',
    list: 'Start the list from $request->user()->notes() instead of Note::all().',
  },
};

const doc = (kind, stack, fix) => ({
  _id: `${kind}-${stack.toLowerCase().replace(/\W/g, '')}`,
  kind,
  stack,
  body: `${stack === 'any' ? 'Any app' : stack}. ${LEAKS[kind]}`,
  fix,
});
export const FIXES = [
  ...Object.entries(ANY).map(([kind, fix]) => doc(kind, 'any', fix)),
  ...Object.entries(STACKS).flatMap(([stack, kinds]) => Object.entries(kinds).map(([kind, fix]) => doc(kind, stack, fix))),
];

/** The fix we'd give without asking anybody: used when Pinecone is off, and to check what it says. */
export const fixFor = (kind, stack) =>
  FIXES.find(f => f.kind === kind && f.stack === stack) ?? FIXES.find(f => f.kind === kind && f.stack === 'any');
