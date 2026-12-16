# Changelog

## 0.1.0 (2026-12-16)


### Features

* add Python colors and customizable corner styles to PyPix ([#33](https://github.com/salasebas/pypix.dev/issues/33)) ([ef41124](https://github.com/salasebas/pypix.dev/commit/ef41124d58cd819af76fe319364b55eb91ad2976))
* migrate PyPix previews to AWS Amplify Gen 3 ([#27](https://github.com/salasebas/pypix.dev/issues/27)) ([9c13fc3](https://github.com/salasebas/pypix.dev/commit/9c13fc36f25151e1e8b974f804f769d7dd44dac4))
* **pypi:** add publishing guide surfaces ([9e0983f](https://github.com/salasebas/pypix.dev/commit/9e0983f081cccabc771f2f5fb7c395419fc7363f))
* **pypi:** enhance API route rules and update UI components for Python package management ([58e5c22](https://github.com/salasebas/pypix.dev/commit/58e5c22a7e76fdb5fa932751aa79c38628686515))
* **pypi:** enhance indexing configuration and implement retry logic for PyPI projects ([fffa23d](https://github.com/salasebas/pypix.dev/commit/fffa23df96f4fad06c1a475e3cbb22b1aa971887))
* **pypi:** expand package inspection ([a9effd5](https://github.com/salasebas/pypix.dev/commit/a9effd5bd8643ea80d6deafd9a82f2acbefb01ea))
* **pypi:** integrate Algolia search provider and update configuration for package indexing ([339a809](https://github.com/salasebas/pypix.dev/commit/339a8091b02055797222e878d8b55c2faf721bf0))
* rename project from npmx to pypix and update related configurations for PyPI support ([9a72987](https://github.com/salasebas/pypix.dev/commit/9a7298728016356208b4fae70472f589fb63ecfb))
* **routeRules:** disable caching for PyPI search API endpoint and add unit test ([e4da823](https://github.com/salasebas/pypix.dev/commit/e4da823a1fcd213b5e640aa4e0f90e5058cfb038))


### Bug Fixes

* **algolia:** use offset pagination for PyPI search ([00afa0b](https://github.com/salasebas/pypix.dev/commit/00afa0be5ba0153f220a789d3896eed2a6d9d4d8))
* **search:** abort stale PyPI search requests ([dd032f5](https://github.com/salasebas/pypix.dev/commit/dd032f56fba097b2d31cc1780f892be363f57323))
* show PyPI metadata and files for the selected release ([#34](https://github.com/salasebas/pypix.dev/issues/34)) ([3225116](https://github.com/salasebas/pypix.dev/commit/32251168287b6580e55cbfab854ad3274af15d69))


### Performance Improvements

* defer Shiki and reuse PyPI requests and public repository metadata ([#11](https://github.com/salasebas/pypix.dev/issues/11)) ([8a2ae6b](https://github.com/salasebas/pypix.dev/commit/8a2ae6b5026de42ae892ea7335700fc23c7fee19))
* move PyPI search to the browser and reduce Vercel origin traffic ([#1](https://github.com/salasebas/pypix.dev/issues/1)) ([a26fdc0](https://github.com/salasebas/pypix.dev/commit/a26fdc0d170f7f807cb46ca9ee11b5e97609124e))
* **pypi:** cache search responses longer ([84793d6](https://github.com/salasebas/pypix.dev/commit/84793d6af2c6908f7e4cf120ecd08ce63bca172d))
* **pypi:** cache simple index conditionally ([73bd580](https://github.com/salasebas/pypix.dev/commit/73bd580a0da4be087d2fbd40f99095e5339b1860))
* reuse PyPI data across builds and cache package renders on demand ([#10](https://github.com/salasebas/pypix.dev/issues/10)) ([9d1a7a9](https://github.com/salasebas/pypix.dev/commit/9d1a7a903a2312b82069c4b20c6e3d7d99caaafb))
* serve popular PyPix pages as static assets on Cloudflare Workers ([#4](https://github.com/salasebas/pypix.dev/issues/4)) ([4e4d4d7](https://github.com/salasebas/pypix.dev/commit/4e4d4d714f0ea61d747a0ee72221881f52b7d7f8))
