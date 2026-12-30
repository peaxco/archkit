# Decisions

Why archkit chose what it did, one file per choice. They were written down after the choices were made, from the reasons
in the rules and the skills. A new choice, or a change to one of these, gets a file of its own with the date.

| Decision                                                                           | Status   |
| ---------------------------------------------------------------------------------- | -------- |
| [0001 Biome for code, fallow for the graph](0001-biome-and-fallow.md)              | Accepted |
| [0002 TypeScript 7](0002-typescript-7.md)                                          | Accepted |
| [0003 Yarn with node_modules](0003-yarn-node-modules.md)                           | Accepted |
| [0004 Text unions, not enums](0004-text-unions.md)                                 | Accepted |
| [0005 axios behind one request()](0005-axios-request.md)                           | Accepted |
| [0006 Valtio for shared client state](0006-valtio.md)                              | Accepted |
| [0007 Files by topic, folders behind an index.ts](0007-files-by-topic.md)          | Accepted |
| [0008 Libraries choose their folders, and say where they run](0008-libraries.md)   | Accepted |
| [0009 A package can bring rules for those who use it](0009-rules-from-packages.md) | Accepted |
| [0010 Waku apps are a kind of their own](0010-waku.md)                             | Accepted |
| [0011 A backend calls other services from src/lib only](0011-backend-requests.md)  | Accepted |

Each file says what was decided, why, and what it costs. archkit's own rules can't be turned off in a project, so a
decision here is where to argue with one.
