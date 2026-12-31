# DirTool 发布核验

`ops/release-verifier` 是发布机核验工具的 GitHub 分支。每份业务副本的 `git dirtool-check` 和 `git dirtool-sync` 使用本仓库 Git 目录内安装的 `dirtool/check.py`。安装版本由本地配置 `dirtool.verifierRevision` 记录。发布流程和定时任务都调用这两个入口。

核验器在同一次检查中读取正式首页和 Nuxt 构建清单。若其中任一构建号与生效 Worker 的发布备注不一致，依次等待 10、25、40 秒后重新读取两处。匹配即继续。第四次仍不一致才以失败退出，并给出预期构建号与两处实测值。GitHub 与 Worker 对应关系、工作区和快进条件继续独立检查。

两份副本的本地配置 `dirtool.primaryCheckout` 和 `dirtool.secondaryCheckout` 指向同一对绝对路径，主副本提供 Wrangler。更新工具时，在两个副本获取同一个已测试的分支提交，把该提交中的 `ops/release/check.py` 安装到各自 Git 目录的 `dirtool/check.py`，核对 Git blob 相同后从两处运行 `git dirtool-check`。

回归测试命令为 `python3 -B -m unittest discover -s ops/release -v`。
