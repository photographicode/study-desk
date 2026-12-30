// These values are public by design: they name the project, they do not unlock it.
// Access is decided by the Google app type (owner only) and the database rule (see README).
export const firebase = {
  apiKey: 'AIzaSyDnK3cDfSC8ZSkK4DP4erxNPaijVZudZI4',
  authDomain: 'rosy-sunspot-519220-u0.firebaseapp.com',
  projectId: 'rosy-sunspot-519220-u0',
  appId: '1:979785053238:web:dd911f7a34e8dd1655d497',
}
export const googleClientId = '979785053238-dsmj8k6ocg8kmue4v216tt2bsovcvk6f.apps.googleusercontent.com'
/** Lets the app make its own "Study desk" calendar. It cannot read or change any other calendar. */
export const calendarScope = 'https://www.googleapis.com/auth/calendar.app.created'
/** Saves in this browser only, with no sign-in. For development and automatic tests, never in the published build. */
export const LOCAL = import.meta.env.MODE !== 'production'
