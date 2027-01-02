# Package search measurements

The first search used to download the full PyPI project list into the browser. The server now keeps that list and returns only the matching names.

Time from the last keystroke to the first matching result, including the 350 ms typing delay. Each cell is the median of five alternating runs, with the range in brackets.

| Network             | Search | Browser index (before) | Server, index loaded |   Server, new instance |
| ------------------- | ------ | ---------------------: | -------------------: | ---------------------: |
| 20 Mbps, 40 ms RTT  | First  | 5,239 ms [5,199-5,258] |     432 ms [425-433] | 1,681 ms [1,502-2,105] |
| 20 Mbps, 40 ms RTT  | Next   |       403 ms [399-421] |     440 ms [435-447] |       439 ms [434-447] |
| 100 Mbps, 20 ms RTT | First  | 1,728 ms [1,708-1,786] |     408 ms [403-411] | 1,574 ms [1,419-1,712] |
| 100 Mbps, 20 ms RTT | Next   |       416 ms [396-421] |     417 ms [413-428] |       429 ms [413-431] |

Each run opened `/search` in a new browser context and searched for `fastly`, then `numpy`, so neither answer was in the browser cache. The new-instance column started a server for each run. The other columns kept one running.

The first search downloaded 10.8 MB before and 1 KB after. The download limited the old version. The typing delay limits the new one.

Chromium used the live list of 985,930 projects on January 2, 2027. A local proxy shaped the browser's traffic. The local server had no CDN and reached PyPI without shaping, so these runs do not measure Amplify.

## Server cost

- The index retains about 39 MB per instance. Loading it took resident memory from 83 MB to about 505 MB, because Node does not return the freed memory at once.
- Loading blocks other requests for up to 374 ms, once per instance and day.
- Searching takes 2.5 ms for `fastly`, 6.5 ms for `django` and 37 ms for `a`, which matches 622,907 names. Sixteen concurrent clients rotated through eight common terms for four seconds and got 161 responses per second without errors.

Parsing the list as one JSON document peaked at 713 MB and blocked requests for 709 ms, so the server reads it as a stream.

## Rejected: a smaller list in the browser

A Brotli list of names takes 4.0 MB. In an earlier run with the same 20 Mbps profile, its first search took 2,352 ms, and every new visitor would still download it.
