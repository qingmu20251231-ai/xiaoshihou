# 小食逅运行说明

使用 Node.js 18 或更高版本。应用只用 Node 内置模块，下载后即可启动。

## 在 Windows 上打开

双击本目录的 **启动.bat**。服务准备好后会打开默认浏览器，再次双击会打开同一个实例。用 **停止.bat** 关闭由该脚本在当前目录、地址和端口启动的实例。

默认地址为 `http://127.0.0.1:3000`。如果提示端口占用，请检查已有服务，或在 PowerShell 中选择其他端口。停止时使用相同的环境变量。

```powershell
$env:PORT = '3001'
& '.\启动.bat'
# 需要关闭时，在同一 PowerShell 窗口执行
& '.\停止.bat'
```

## 从终端启动

在包含 `babyfood` 和 `交付包` 的项目根目录执行以下命令。第一条检查知识库结构、引用和数值锚点，第二条启动服务。终端显示访问地址，按 Ctrl+C 停止。

```sh
npm run verify:kb
npm start
```

也可直接在 `babyfood` 目录执行 `node server.js`。Windows 上若当前 PowerShell 限制运行 npm.ps1，可使用 `npm.cmd start`。

## 目录与数据

```text
项目根目录/
  package.json
  babyfood/
    server.js
    data/
      state.json           首次保存记录时生成
      ai-config.json       可选，包含服务端模型配置
  交付包/04-知识库/
    data/                  应用使用的知识库
    verify/verify.js       知识库自检
```

默认路径按程序位置解析。自定义部署可以通过 `KB_DIR` 指定知识库的数据目录，通过 `BABYFOOD_DATA_DIR` 指定记录与模型配置的目录。建议使用绝对路径。知识库缺少应用所需文件或无法解析时，启动终端会显示具体原因。

同一服务下的设备共享记录。定期备份 `state.json`，或在「我的」中导出。

## 浏览器验收

安装 Python、Python 的 Playwright 包和 Chrome 后，在项目根目录运行以下命令。两套验收都会新建临时数据目录、独立端口和测试档案，运行完毕后关闭各自的服务。

```sh
python babyfood/tests/e2e.py
python babyfood/tests/click_audit.py
```

终端会显示本次报告的保存位置。可用 `--output 路径` 指定报告的父目录。

## 在同一 Wi-Fi 下用手机访问

默认只监听本机。需要家庭成员共同使用时，在受信任的局域网内从项目根目录运行以下命令。

```powershell
$env:HOST = '0.0.0.0'
npm.cmd start
```

在电脑上用 `ipconfig` 查询当前 Wi-Fi 的 IPv4 地址。手机连接同一 Wi-Fi，浏览器打开 `http://电脑的局域网IP:3000`。如有需要，在 Windows 防火墙中仅允许专用网络访问。移动浏览器也可将页面添加到主屏幕。

## 可选模型问答

默认可用本地知识库问答。需要模型服务时，在应用的模型设置中填写 OpenAI 兼容服务的接口地址、模型名和密钥，或将 `data/ai-config.example.json` 复制为 `ai-config.json` 后编辑。接口地址通常以 `/v1` 结尾。密钥保存在服务端数据目录中。

## 部署到 Linux 服务器

同时上传 `babyfood` 和 `交付包/04-知识库`，保持两个顶层目录相邻。例如应用位于 `/opt/babyfood`，知识库位于 `/opt/交付包/04-知识库/data`。可在应用目录执行 `node server.js`，或交由 systemd 管理。

```ini
[Unit]
Description=BabyFood
After=network.target

[Service]
WorkingDirectory=/opt/babyfood
ExecStart=/usr/bin/node /opt/babyfood/server.js
Environment=HOST=127.0.0.1
Environment=PORT=3000
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

将服务文件保存到 `/etc/systemd/system/babyfood.service`，确认 `ExecStart` 中的 Node 路径与 `command -v node` 一致，然后执行 `sudo systemctl daemon-reload` 和 `sudo systemctl enable --now babyfood`。

应用采用家庭共享数据模式，没有用户登录。远程访问应通过受控 VPN，或使用具有身份验证和 HTTPS 的反向代理，应用端口保留在内网。
