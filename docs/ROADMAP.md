# Roadmap

The first release models a single route with a common wait limit and a
fixed rate per vehicle kilometer. Next questions for the lab follow.

1. **How much could holding cost before the dispatch choice changes?**
   Compute exact breakpoints across all feasible trip counts. Verify
   ties and the cent on either side against the current planner.
2. **What happens with a daily truck limit?** Report infeasible days
   explicitly and prove the revised planner against small calendars.
   Limited availability changes the argument for immediate departure.
3. **How sensitive are emissions to payload?** Separate outbound and
   return assumptions, retain the current constant-rate case and document
   source boundaries and reuse terms before including observed values.
