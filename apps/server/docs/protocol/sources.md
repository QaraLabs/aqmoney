# Public ZenMoney repositories (github.com/zenmoney, checked 2026-12-05)

| Repo        | What                                                                                                                   | Licence    |
| ----------- | ---------------------------------------------------------------------------------------------------------------------- | ---------- |
| ZenPlugins  | bank sync plugins (run on the device), receipt fetchers incl. Kazakh fiscal operators; its wiki is the API description | GPL-3.0    |
| skills      | MCP plugin description, financial-brief prompt                                                                         | MIT        |
| sms-formats | ~7000 bank SMS regexes, a webhook service                                                                              | none found |
| banks       | ~1800 institutions with ids and icons                                                                                  | none found |
| brands      | ~16800 brand icons by domain                                                                                           | none found |
| cashbacks   | cashback category -> MCC rules                                                                                         | none found |
| JsBridge    | Kotlin JS engine bridge                                                                                                | none found |
| i.zenmoney  | 2013 web app on the old `/v2/diff` protocol                                                                            | none found |

None contains the diff server.

## Bank sync and ZenPlugins

Bank sync and receipts (`src/banks`, `src/receipts`) run ZenPlugins' plugins unmodified in a separate Node.js process. ZenPlugins is the submodule `contrib/ZenPlugins`, pinned to a commit; no ZenPlugins file is committed here. The repository is GPL-3.0 for that reason. Facts about the plugin contract (the `scrape` arguments and result, `syncIds`, the overlap of repeated runs, plugin data saved on success and failure) come from reading ZenPlugins' documentation and types; the code implementing them here is ours.

## The repositories without a licence

`banks`, `brands`, `sms-formats` and `cashbacks` have no licence. They may be added as git submodules, with nothing copied into our files, for private use at the owner's risk; a public deployment needs ZenMoney's permission (owner's decision, 2026-12-06). Only `banks` is used, as the submodule `contrib/banks`, for the bank logos of the web app. No code reads the other three, so they are not added.
