# Changelog

## 0.1.0 (2027-01-02)


### Features

* add Python colors and customizable corner styles to PyPix ([#33](https://github.com/salasebas/pypix.dev/issues/33)) ([ef41124](https://github.com/salasebas/pypix.dev/commit/ef41124d58cd819af76fe319364b55eb91ad2976))
* **charts:** add zoom, full screen and PNG export ([#50](https://github.com/salasebas/pypix.dev/issues/50)) ([4cda78f](https://github.com/salasebas/pypix.dev/commit/4cda78f82ca93008d1fc34d7d5aba79bc9793433))
* **compare:** compare pinned pypi releases side by side ([#42](https://github.com/salasebas/pypix.dev/issues/42)) ([7e80792](https://github.com/salasebas/pypix.dev/commit/7e807929103066aae492b8f03c65ab2e6c098e3b))
* **compare:** count total dependencies for a chosen python environment ([#49](https://github.com/salasebas/pypix.dev/issues/49)) ([5686349](https://github.com/salasebas/pypix.dev/commit/5686349bc00270576be7f10a52db767708913c86))
* **compare:** show project status and weekly downloads once per project ([#58](https://github.com/salasebas/pypix.dev/issues/58)) ([d906cad](https://github.com/salasebas/pypix.dev/commit/d906cad9899df5f6f8d7c3b2418a7e03a6f033a6))
* migrate PyPix previews to AWS Amplify Gen 3 ([#27](https://github.com/salasebas/pypix.dev/issues/27)) ([9c13fc3](https://github.com/salasebas/pypix.dev/commit/9c13fc36f25151e1e8b974f804f769d7dd44dac4))
* **package:** add a statistics tab with a download heatmap and wheel coverage ([#59](https://github.com/salasebas/pypix.dev/issues/59)) ([2c6012a](https://github.com/salasebas/pypix.dev/commit/2c6012a665b0d94845d8e1e851e8eeb4a974f111))
* **package:** publish SVG download charts for project READMEs ([#57](https://github.com/salasebas/pypix.dev/issues/57)) ([e5de8e9](https://github.com/salasebas/pypix.dev/commit/e5de8e9a061e8b12535e5a1d1ac828f4e645266e))
* **package:** show downloads by release from ClickPy ([#51](https://github.com/salasebas/pypix.dev/issues/51)) ([b253bb7](https://github.com/salasebas/pypix.dev/commit/b253bb757c26bd7c9a045d830dad94477dcf7f69)), refs [#9](https://github.com/salasebas/pypix.dev/issues/9)
* **package:** show PyPI download totals and trends by Python version and OS ([#43](https://github.com/salasebas/pypix.dev/issues/43)) ([bd50ca8](https://github.com/salasebas/pypix.dev/commit/bd50ca809363aa48c6794c3c513bbf4ecf48e134)), refs [#7](https://github.com/salasebas/pypix.dev/issues/7)
* **package:** show release notes from GitHub, GitLab and Codeberg ([#55](https://github.com/salasebas/pypix.dev/issues/55)) ([2a8f186](https://github.com/salasebas/pypix.dev/commit/2a8f1861a3b77f4c48804a29b2063f17dfbaf7e5)), refs [#16](https://github.com/salasebas/pypix.dev/issues/16)
* **pypi:** add publishing guide surfaces ([9e0983f](https://github.com/salasebas/pypix.dev/commit/9e0983f081cccabc771f2f5fb7c395419fc7363f))
* **pypi:** enhance API route rules and update UI components for Python package management ([58e5c22](https://github.com/salasebas/pypix.dev/commit/58e5c22a7e76fdb5fa932751aa79c38628686515))
* **pypi:** enhance indexing configuration and implement retry logic for PyPI projects ([fffa23d](https://github.com/salasebas/pypix.dev/commit/fffa23df96f4fad06c1a475e3cbb22b1aa971887))
* **pypi:** expand package inspection ([a9effd5](https://github.com/salasebas/pypix.dev/commit/a9effd5bd8643ea80d6deafd9a82f2acbefb01ea))
* **pypi:** integrate Algolia search provider and update configuration for package indexing ([339a809](https://github.com/salasebas/pypix.dev/commit/339a8091b02055797222e878d8b55c2faf721bf0))
* rename project from npmx to pypix and update related configurations for PyPI support ([9a72987](https://github.com/salasebas/pypix.dev/commit/9a7298728016356208b4fae70472f589fb63ecfb))
* **routeRules:** disable caching for PyPI search API endpoint and add unit test ([e4da823](https://github.com/salasebas/pypix.dev/commit/e4da823a1fcd213b5e640aa4e0f90e5058cfb038))
* **search:** show package details and compare from search results ([#61](https://github.com/salasebas/pypix.dev/issues/61)) ([9d38a4f](https://github.com/salasebas/pypix.dev/commit/9d38a4fa055b82546dcf6b2a8d11cf6d4982168e))
* **ui:** animate collapsible sections, groups and folders with UI SDK ([#53](https://github.com/salasebas/pypix.dev/issues/53)) ([43af65b](https://github.com/salasebas/pypix.dev/commit/43af65bf7bf2b69a8151ff236e3dbea671990e7b))
* **ui:** animate the selected state of tab controls ([#52](https://github.com/salasebas/pypix.dev/issues/52)) ([a8c2bf3](https://github.com/salasebas/pypix.dev/commit/a8c2bf30cfff0b838d580d4a0918eddc4aaac62e))
* **ui:** share one set of primitives across selects, menus and popovers ([#62](https://github.com/salasebas/pypix.dev/issues/62)) ([2924017](https://github.com/salasebas/pypix.dev/commit/2924017bf44d5e4b2e29b5a0c50a95ab317455fd))


### Bug Fixes

* **algolia:** use offset pagination for PyPI search ([00afa0b](https://github.com/salasebas/pypix.dev/commit/00afa0be5ba0153f220a789d3896eed2a6d9d4d8))
* keep file links on the compared distribution ([#37](https://github.com/salasebas/pypix.dev/issues/37)) ([b3e99b4](https://github.com/salasebas/pypix.dev/commit/b3e99b45184234705cd81912c8748343637de9f8))
* prevent layout shifts on first paint and package navigation ([#48](https://github.com/salasebas/pypix.dev/issues/48)) ([348fb34](https://github.com/salasebas/pypix.dev/commit/348fb3491804e366300937f5f40a0bc8175a8e1b))
* **pypi:** exclude fully withdrawn groups in groupAdvisories ([#38](https://github.com/salasebas/pypix.dev/issues/38)) ([f2615f5](https://github.com/salasebas/pypix.dev/commit/f2615f512e3810e52ecfb9ed00dc9c554e3d8484))
* **pypi:** preserve encoded file paths and distribution choices on the server ([#40](https://github.com/salasebas/pypix.dev/issues/40)) ([4f41a7d](https://github.com/salasebas/pypix.dev/commit/4f41a7db4eaf515c654fb02af6e276e101e47fcc))
* read package code and diffs from PyPI and link published docs ([#36](https://github.com/salasebas/pypix.dev/issues/36)) ([891e347](https://github.com/salasebas/pypix.dev/commit/891e3479ae1c3371a5cde91039aa75451f79ae89))
* **readme:** preserve links, code and images across PyPI releases ([#39](https://github.com/salasebas/pypix.dev/issues/39)) ([bc5cc41](https://github.com/salasebas/pypix.dev/commit/bc5cc41caac6a3e2fecb4d34939053af03c28c32))
* **search:** abort stale PyPI search requests ([dd032f5](https://github.com/salasebas/pypix.dev/commit/dd032f56fba097b2d31cc1780f892be363f57323))
* show PyPI metadata and files for the selected release ([#34](https://github.com/salasebas/pypix.dev/issues/34)) ([3225116](https://github.com/salasebas/pypix.dev/commit/32251168287b6580e55cbfab854ad3274af15d69))


### Performance Improvements

* defer Shiki and reuse PyPI requests and public repository metadata ([#11](https://github.com/salasebas/pypix.dev/issues/11)) ([8a2ae6b](https://github.com/salasebas/pypix.dev/commit/8a2ae6b5026de42ae892ea7335700fc23c7fee19))
* move PyPI search to the browser and reduce Vercel origin traffic ([#1](https://github.com/salasebas/pypix.dev/issues/1)) ([a26fdc0](https://github.com/salasebas/pypix.dev/commit/a26fdc0d170f7f807cb46ca9ee11b5e97609124e))
* **package:** reuse navigation payloads and isolate version queries ([#41](https://github.com/salasebas/pypix.dev/issues/41)) ([28fae07](https://github.com/salasebas/pypix.dev/commit/28fae073d043d3ab908ceb6a19783acfe3794df7))
* **pypi:** cache search responses longer ([84793d6](https://github.com/salasebas/pypix.dev/commit/84793d6af2c6908f7e4cf120ecd08ce63bca172d))
* **pypi:** cache simple index conditionally ([73bd580](https://github.com/salasebas/pypix.dev/commit/73bd580a0da4be087d2fbd40f99095e5339b1860))
* reuse PyPI data across builds and cache package renders on demand ([#10](https://github.com/salasebas/pypix.dev/issues/10)) ([9d1a7a9](https://github.com/salasebas/pypix.dev/commit/9d1a7a903a2312b82069c4b20c6e3d7d99caaafb))
* **search:** search PyPI names on the server ([#56](https://github.com/salasebas/pypix.dev/issues/56)) ([4e679e1](https://github.com/salasebas/pypix.dev/commit/4e679e1a96353310cc611c0df609855e2c88a3ce))
* serve popular PyPix pages as static assets on Cloudflare Workers ([#4](https://github.com/salasebas/pypix.dev/issues/4)) ([4e4d4d7](https://github.com/salasebas/pypix.dev/commit/4e4d4d714f0ea61d747a0ee72221881f52b7d7f8))
