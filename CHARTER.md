# Freight Consolidation Lab

When can a shipper save a truck trip by holding pallets, and when would
storage cost more than the trip? This project compares two decisions on
one route, minimizing dispatch and holding costs or minimizing trips.

Each result should be reproducible from a small, explicitly hypothetical
input. A reader should be able to trace every pallet to a departure,
check the wait limit and reconcile cost and emissions with the trips.
The first release will work locally without a server account, a data
subscription or an internet connection. It will make the same calculations
available to analysts running a script and to people using a browser.

We will keep scenario assumptions visible and separate from measured
freight data. Real fleet constraints, delivery times and emissions claims
require their own evidence and are outside this first model.
