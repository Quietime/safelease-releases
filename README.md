# SafeLease SG · 新加坡租房工具

[打开网站](https://quietime.github.io/safelease-releases/) · [使用网页版](https://quietime.github.io/safelease-releases/web/) · [下载 Android 1.6.2](app/SafeLease-SG-1.6.2.apk)

在看房前核对房源信息，入住时记录物品状况，退租时按证据逐项检查押金扣款。工具提供整理清单，具体争议仍以合同和适用法律为准。

## 安装与校验

此仓库维护网页、签名安装包和 [Android 更新清单](app/update.json)。Android 9 及以上可安装。更新时请确认系统提示的包名为 `sg.safelease.presentation`，不要为了绕过签名不一致而卸载已有应用。

在 `app/` 目录运行 `sha256sum -c SHA256SUMS.txt` 核对文件完整性。使用 Android SDK 的 `apksigner verify --print-certs` 核对签名。

## 发布前检查

使用 Python 3.11+ 在仓库根目录运行 `python tools/verify_release.py`。配置好 Android SDK 后可加 `--android` 核对包名、版本号、最低系统要求和发布证书。更新版本时同步改变下载页、清单和校验文件。

请勿将真实租约、身份文件、账单或含地址的截图提交到公开仓库或问题区。
