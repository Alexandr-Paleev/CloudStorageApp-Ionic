/**
 * The dashboard's code. Its route fetches it, and so does the demo button
 * (Login), ahead of the route: the server takes seconds to make a demo
 * account, and the dashboard is where it lands. One importer for both, so
 * both ask for the same chunk.
 */
export const loadDashboard = () => import('./Dashboard');
