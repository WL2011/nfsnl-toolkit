# 跨设备同步服务（Supabase 版）

「肝它」页面的跨设备同步可以用 Supabase 的免费数据库：网页直接调用两个数据库函数，不需要额外的服务器。SQL 在 [sync.sql](sync.sql)。

## 建库（只做一次）

1. 打开 [supabase.com](https://supabase.com)，用 GitHub 登录。
2. **New project**：
   - Name：`nfsnl-sync`（随意）
   - Database Password：自己设一个，自己保存（网站用不到它，不要发给别人）
   - Region：选离玩家近的，例如 **Northeast Asia (Tokyo)** 或 **Southeast Asia (Singapore)**
   → Create new project，等一两分钟建好。
3. **建表和函数**：左侧 **SQL Editor** → New query → 把 `supabase/sync.sql` 的全部内容粘进去 → 右下 **Run**。看到 `Success. No rows returned` 就好了（再运行一次也没关系）。
4. **拿地址和 key**：左侧 **Project Settings → API Keys**（或 Data API）：
   - **Project URL**，形如 `https://abcdxyz.supabase.co`
   - **anon public** key（以 `eyJ` 开头），或者新版的 **publishable** key（以 `sb_publishable_` 开头），哪个都行
   这两个是给网页用的，本来就是公开的；**不要**用 `service_role` / `secret` key。
5. 把这两个填进 `assets/sync.js` 顶部 `SERVICE` 的 `supabaseUrl`、`supabaseKey`，构建并推送后，「肝它」页面就会出现同步栏。

## 说明

- 表打开了行级安全、没有任何策略，网页不能直接读写；只能调用 `sync_get` / `sync_put` 两个函数，而且必须给出同步码，只能读写那一份。
- 存的只是材料记录（各赛事已获得材料、零件目标、重跑标记、采购清单赛事版本），没有账号和个人信息。
- 免费项目**连续 7 天没有任何请求会被暂停**，暂停后在 Supabase 后台点一下 Restore 就恢复，数据不会丢。有人在用同步就不会暂停。
- 本机调试：`node tools/sync-mock.js`，然后在网站的浏览器控制台执行
  `localStorage.setItem('nfsnl:sync-service', JSON.stringify({ supabaseUrl: 'http://127.0.0.1:8787', supabaseKey: 'test' })); location.reload()`；
  调试完 `localStorage.removeItem('nfsnl:sync-service')`。
