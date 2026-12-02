# dsh-deeds

把**真事**记下来，当下一次开口时作为背景告诉她。

## 它解决什么

GUI 会话里的情绪是冻的：`mood-state.json` 停在 2026-11-15，精力 100/100、热情 95/100，跟今天干了什么毫无关系。原因是写这份文件的只有 QQ 通道，而通道停了。

这个插件不去改那些数字，只做最底下一层：记工具层面的成败，下一轮说一句「刚才办成了几件、哪个卡住了」。她看到的是真发生过的事，语气自然会有区别。

## 为什么不是「情绪」

两个理由，都很硬：

1. **没人判得了好坏。** 工具报错不一定坏——排查本来就该报错；任务办成也不一定好——可能是干了个不该干的活。硬要打分，就是又造一套查表。
2. **会双写。** `mood-state.json` 归 `dsh-onebot-companion` 的 QQ 通道管。这边再写一遍，同一个数被两个人扣，比不写更糟。`mood-bridge.js` 的注释里写着这句原话。

所以：只记事实，不改数值，不判好坏。

## 它做什么

- 挂 `tools/post-execute`，每次工具调用结束后记一条 `{ at, ok, what, detail }`，最多留 24 条。
- 挂 `agent/pre-step`，把最近 180 分钟内的事拼成人话，塞进这一轮的 messages 末尾。
- **一轮只塞一次**（`maxPerTurn`），内容跟已塞过的相同就不再塞。不设这道闸的话，每步都塞，几步之后上下文里全是记账，真话反而没了——中文思考锚就是这么攒到 103 条的。

拼出来的样子：

```
你手上刚才这些是真的：办成了 2 件，卡住 1 次，最近一次是 bash，报的是「ENOENT」。不用专门提，语气自然带出来就行。
```

只给背景，不给指令。2026-11-25 的教训：提示词里写成清单，她就照着清单念。

## 它不做什么

- **不记模型自己说的话。** 会自我强化。yuanlife 上吃过亏——她把自己编的「中午还没吃」写进记忆，之后天天复述。
- **不改任何情绪数值。**
- 失败口径与 `dsh-loop-guard` 一致：`isError === true` / `ok === false` / `success === false` / `error != null` 才算失败，其余一律当成功。宁可漏报——误判一次失败，她下一轮会没有依据地垂头丧气，比漏报更糟。

## 配置

```yaml
- insert:
    - id: deeds
      name: "@qzsecftb/dsh-deeds"
      config:
        enabled: true
        keep: 24          # 最多留多少条账
        windowMin: 180    # 只提最近多少分钟内的事
        maxPerTurn: 1     # 一轮最多塞几次
```

状态文件：`~/.dsh/var/deeds.json`。写入用「先写 .tmp 再 rename」，断电不会留半截 JSON。

## 测试

```bash
node test/selftest.mjs
```

31 条，每条都能变红。删掉 `lib/deeds.js` 里 `isFailure` 的 `isError` 判断，「isError:true 算失败」当场挂。

## 装

```bash
pnpm add git+https://github.com/xfgil/dsh-deeds.git
```

然后在 profile 的 `dsh.profile.bundles` 里加一条，重启生效。

## 环境要求

- DSH `>=0.2.0-rc.2`
- Node `>=22`

## 免责声明

自用工具，按「原样」提供，不附带任何担保。作者不对使用后果承担责任。

## License

MIT