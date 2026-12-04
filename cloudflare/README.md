# 跨设备同步服务（Cloudflare Worker + D1）

网页「肝它」页面的跨设备同步靠这个小服务存进度：一个同步码对应一份材料记录。代码是 [sync-worker.js](sync-worker.js)，全部用 Cloudflare 免费额度（D1 免费版每天 10 万次写入、500 万次读取）。

## 部署（只做一次，全部在 Cloudflare 网页后台点）

1. 登录 [dash.cloudflare.com](https://dash.cloudflare.com)。
2. **建数据库**：左侧「存储和数据库」→「D1 SQL 数据库」→「创建数据库」，名字填 `nfsnl-sync`，其余默认 →「创建」。表不用自己建，服务第一次收到请求时会自动建。
3. **建 Worker**：左侧「计算（Workers）」→「Workers 和 Pages」→「创建」→「从 Hello World 开始」，名字填 `nfsnl-sync` →「部署」。
4. **换成同步代码**：部署完点「编辑代码」，把编辑器里原有的内容全删掉，换成本仓库 `cloudflare/sync-worker.js` 的全部内容 → 右上角「部署」。
5. **绑定数据库**：回到这个 Worker 的页面 →「设置」(Settings) →「绑定」(Bindings) →「添加」→「D1 数据库」：
   - 变量名称：`DB`（必须是这三个大写字母）
   - D1 数据库：选 `nfsnl-sync`
   → 保存/部署。
6. **试一下**：在浏览器打开 `https://nfsnl-sync.<你的子域>.workers.dev/v1/AAAAAAAAAAAAAAAA`，看到类似 `{"now":…,"items":{}}` 就是好了。若是 `D1 binding DB missing`，说明第 5 步的变量名不对或还没保存。
7. 把 Worker 地址（`https://nfsnl-sync.<你的子域>.workers.dev`）填进 `assets/sync.js` 顶部 `SERVICE` 的 `workerUrl`，构建并推送后，「肝它」页面就会出现同步栏。

## 说明

- 只允许 `https://wl2011.github.io` 和本机调试地址的网页调用。网站换了域名时，在 Worker「设置 → 变量和机密」加一个 `ALLOW_ORIGINS`，填允许的地址（多个用逗号隔开）。
- 存的只是材料记录（各赛事已获得材料、零件目标、重跑标记、采购清单赛事版本），没有账号和个人信息；谁有同步码谁就能读写那一份。
- `workers.dev` 域名在国内部分地区可能连不上；有自己的域名时，可在 Worker「设置 → 域和路由」加一个自定义域名，再把 `workerUrl` 换成它。
- 本机调试：`node tools/sync-mock.js`（在内存里模拟同一个服务），然后在网站的浏览器控制台执行
  `localStorage.setItem('nfsnl:sync-service', JSON.stringify({ workerUrl: 'http://127.0.0.1:8787' })); location.reload()`；调试完 `localStorage.removeItem('nfsnl:sync-service')`。
