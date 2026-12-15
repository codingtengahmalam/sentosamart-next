# Build a minimal back office in this repo

The PRD treats the back office (regions, stores, product catalog, admin-managed users) as an existing system. No such system exists. We build only what monitoring needs here: admin CRUD for regions and stores, admin-created users with a role and location scope, and a product catalog filled by a seeder with no CRUD screen. Public registration is turned off. We did not integrate with a separate back office because there is none to integrate with.

## Consequences

Stores cannot move between regions. A store's region can be corrected only while the store is not connected yet; after its first successful pull the region is locked. If moving is ever needed, past sales would have to be regrouped by the store's current region.
