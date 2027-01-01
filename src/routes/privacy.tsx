// What the app keeps about people, for anyone to read. It has to match what the code does, so change it along with anything new that's stored, sent anywhere or shown to someone else.
import { createFileRoute, Link } from "@tanstack/react-router";
import { INVITE_DAYS } from "../lib/invites";
import { LOG_YEARS } from "../lib/kitchen";
import { CHANGE_DAYS, LIST_DAYS } from "../lib/offline";
import { MAX_SESSIONS } from "../lib/session";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy | Budget for Your Belly" }] }),
  component: Privacy,
});

function Privacy() {
  const { user } = Route.useRouteContext();
  return (
    <main className="page medium">
      <h1>Privacy</h1>
      <p>What we keep about you, why, for how long, and who can see it. We only use it to run the app. There are no adverts and no tracking, and we don't sell what you tell us.</p>
      <section className="card">
        <h2>What we keep, and why</h2>
        <ul>
          <li><strong>Your name and email</strong>, so you can sign in. We don't send emails, and we don't check that the address is yours.</li>
          <li>
            <strong>Allergies, intolerances and conditions, diet, and foods you leave out</strong>, to keep meals that don't suit you off your plan. These can say something about your health, or the health of the people you
            cook for, so take care who else can use your account. The planner needs an answer to each, and "none" is one.
          </li>
          <li><strong>Who you're feeding</strong>: any names you give them, whether you put them down as a woman, a man or a child, whether they want to lose, keep or gain weight, and their calorie goals, to work out how much food you need.</li>
          <li><strong>Your money</strong>: income, budgets, regular costs, spending and savings, to show what's left. We never ask for bank or card details.</li>
          <li><strong>Your food</strong>: meal plans, recipes, ratings, tags, ingredients you swap or add, shopping lists, leftovers and prices you type in.</li>
          <li><strong>What you have at home</strong>: the food and other things you list on the Kitchen page, how much there is, where you keep it, use-by dates, what it costs and when to remind you, to plan meals around it and say what needs topping up or using.</li>
          <li><strong>What happens to it</strong>: when you top things up, what you throw away and which meals you've cooked, to suggest reminders, work out costs and keep your amounts right.</li>
          <li><strong>Your password, recovery code and sign-ins</strong>: only a scrambled form of each, which we can't turn back into the original, and when you signed in and made the code.</li>
          <li><strong>Your internet address</strong>, for a short time, when you open an invite, sign up, sign in, use a recovery code, type your password on your Profile page or import a recipe. We count attempts from each address so nobody can keep guessing.</li>
          <li><strong>The email of someone who's been invited</strong> and hasn't signed up yet, so the invite makes an account for the right person.</li>
        </ul>
      </section>
      <section className="card">
        <h2>On your device</h2>
        <ul>
          <li><strong>A cookie</strong> that keeps you signed in.</li>
          <li><strong>Your last few shopping lists</strong>, so they work with no signal, and any changes to them that haven't reached us yet.</li>
          <li><strong>Your colours</strong>, and light or dark, if you choose them.</li>
        </ul>
        <p>Anyone who can use your browser may be able to see these. Sign out on a device you share.</p>
      </section>
      <section className="card">
        <h2>How long for</h2>
        <ul>
          <li><strong>Your account and everything in it</strong>: until you delete it. We don't delete accounts that aren't used.</li>
          <li><strong>When you topped things up, and what you threw away</strong>: about {LOG_YEARS} years. Older records go the next time you add one.</li>
          <li><strong>An invite</strong>: until it's used or cancelled. It stops working after {INVITE_DAYS} days, and is removed the next time whoever runs the app opens their Profile page.</li>
          <li><strong>Something you delete in the app</strong>: where there's an Undo button, for about 10 minutes, so it can bring it back.</li>
          <li><strong>Staying signed in</strong>: 30 days from when you last opened the app, in up to {MAX_SESSIONS} browsers or devices at once. Signing in on another signs out the one that's gone longest without being opened, give or take a day.</li>
          <li><strong>Counts of attempts, with internet addresses</strong>: about an hour.</li>
          <li><strong>Shopping lists on your device</strong>: until you sign out there, or {LIST_DAYS} days after they were last saved.</li>
          <li><strong>Changes that haven't been sent</strong>: up to {CHANGE_DAYS} days on that device, even if you sign out, unless you choose to discard them.</li>
        </ul>
        <p className="muted">Old lists and changes are cleared the next time the app is opened on that device.</p>
      </section>
      <section className="card">
        <h2>Who can see it</h2>
        <ul>
          <li><strong>Other people who use the app</strong> can't see any of it. The one exception is whoever runs the app: their own recipes, and prices for what's in them, are shared with everyone.</li>
          <li>
            <strong>Whoever runs this app</strong> can't see what's in your account in the app, only whether an email they invite already has one, but they look after its database, where they could read everything except your password and codes.
            They can also make a one-time code that opens your account, for when you're locked out. It works once, within 24 hours. It sets a new password, so if someone else used one, your old password would stop working and you'd be signed out.
          </li>
          <li>
            <strong>Cresslet</strong>, the company whose servers the app and its database run on. It keeps a log of visits to the app and of errors, and backups of the database, so something you've deleted can stay in a backup for a while.
            Visits reach it through Cloudflare, which sees your internet address.
          </li>
        </ul>
      </section>
      <section className="card">
        <h2>Other websites</h2>
        <p>
          If you import a recipe from a link, our server opens that page for you. The website gets the link, but not your name, your email or your internet address. When you follow a link from here to a supermarket or another website,
          you're on their site, and their own privacy rules apply.
        </p>
      </section>
      <section className="card">
        <h2>Get a copy, or delete it all</h2>
        <p>
          Both are on your {user ? <Link to="/profile">Profile page</Link> : "Profile page, once you've signed in"}. You can download what you've told us as a file, which says what it leaves out. You can delete your account, which removes it and everything in it from the
          app's database straight away, and from the device you do it on. Only the account that runs the app can't be deleted there.
        </p>
        <p>
          Another phone or computer you've used clears its shopping lists, and any changes it hadn't sent, the next time you load the app there online. Those changes are never sent. To clear one without opening the app, delete this site's data in that browser's settings.
        </p>
        <p>You can change most of what you've told us in the app. For your name or email, or a question about your data, ask whoever runs this app.</p>
      </section>
    </main>
  );
}
