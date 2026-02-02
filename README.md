# Blueshift Anchor Escrow

一个基于 Anchor 框架构建的 Solana 链上托管（Escrow）智能合约程序，支持 Token-2022 标准，实现安全的代币交换托管功能。

## 功能特性

- ✅ **创建托管** (`make`): 创建者可以锁定 Token A 并指定期望收到的 Token B 数量
- ✅ **完成交易** (`take`): 接收者可以用 Token B 换取托管中的 Token A
- ✅ **退款** (`refund`): 创建者可以取消托管并取回 Token A
- ✅ **Token-2022 支持**: 完全兼容 Solana Token-2022 程序
- ✅ **安全验证**: 完整的账户验证和权限检查
- ✅ **自动账户管理**: 支持关联代币账户（ATA）的自动创建和关闭

## 前置要求

- [Rust](https://www.rust-lang.org/tools/install) (最新稳定版)
- [Solana CLI](https://docs.solana.com/cli/install-solana-cli-tools) (v1.18+)
- [Anchor](https://www.anchor-lang.com/docs/installation) (v0.32+)
- [Node.js](https://nodejs.org/) (v18+) 和 [Yarn](https://yarnpkg.com/)

## 安装步骤

1. **克隆仓库**
   ```bash
   git clone git@github.com:davidweb3-ctrl/blueshift_anchor_escrow.git
   cd blueshift_anchor_escrow
   ```

2. **安装依赖**
   ```bash
   # 安装 Rust 依赖（Anchor 会自动处理）
   anchor build

   # 安装 Node.js 依赖
   yarn install
   ```

3. **配置 Solana CLI**
   ```bash
   # 设置到本地网络（用于测试）
   solana config set --url localhost

   # 生成测试钱包（如果还没有）
   solana-keygen new
   ```

## 使用方法

### 构建程序

```bash
anchor build
```

这将编译 Rust 程序并生成 IDL 文件到 `target/idl/` 目录。

### 运行测试

```bash
# 运行所有测试（会自动启动本地验证器）
anchor test

# 如果验证器已在运行，跳过启动步骤
anchor test --skip-local-validator
```

测试套件包含：
- ✅ 创建托管测试
- ✅ 正常退款测试
- ✅ 关闭账户后的退款测试（验证 `init_if_needed` 功能）

### 部署到本地网络

```bash
# 启动本地验证器（在另一个终端）
solana-test-validator

# 部署程序
anchor deploy
```

### 部署到开发网络（Devnet）

```bash
# 切换到 devnet
solana config set --url devnet

# 获取测试 SOL
solana airdrop 2

# 部署程序
anchor deploy --provider.cluster devnet
```

## 程序指令说明

### 1. `make` - 创建托管

创建者锁定 Token A 并指定期望收到的 Token B 数量。

**参数：**
- `seed: u64` - 唯一种子值，用于生成 PDA
- `receive: u64` - 期望收到的 Token B 数量
- `amount: u64` - 锁定的 Token A 数量

**账户要求：**
- `maker`: 创建者（签名者）
- `escrow`: 托管 PDA 账户（自动创建）
- `mint_a`: Token A 的 mint 地址
- `mint_b`: Token B 的 mint 地址
- `maker_ata_a`: 创建者的 Token A 关联账户
- `vault`: 托管金库账户（自动创建）

**示例：**
```typescript
await program.methods
  .make(seed, receiveAmount, depositAmount)
  .accounts({
    maker: maker.publicKey,
    escrow,
    mintA,
    mintB,
    makerAtaA,
    vault,
    // ... 其他账户
  })
  .signers([maker])
  .rpc();
```

### 2. `take` - 完成交易

接收者用 Token B 换取托管中的 Token A。

**账户要求：**
- `taker`: 接收者（签名者）
- `escrow`: 托管账户
- `maker`: 创建者账户
- `taker_ata_a`: 接收者的 Token A 账户
- `taker_ata_b`: 接收者的 Token B 账户
- `maker_ata_b`: 创建者的 Token B 账户
- `vault`: 托管金库账户

### 3. `refund` - 退款

创建者取消托管并取回 Token A。

**功能：**
- 将金库中的所有 Token A 转回创建者
- 关闭金库账户，租金返还给创建者
- 关闭托管 PDA，租金返还给创建者
- 如果创建者的 Token A 账户不存在，会自动创建（`init_if_needed`）

**账户要求：**
- `maker`: 创建者（签名者）
- `escrow`: 托管账户
- `mint_a`: Token A 的 mint 地址
- `vault`: 托管金库账户
- `maker_ata_a`: 创建者的 Token A 账户（如果不存在会自动创建）

## 项目结构

```
blueshift_anchor_escrow/
├── programs/
│   └── blueshift_anchor_escrow/
│       └── src/
│           ├── lib.rs              # 程序入口点
│           ├── state.rs            # 状态定义（Escrow 结构）
│           ├── errors.rs           # 错误定义
│           └── instructions/
│               ├── mod.rs          # 指令模块导出
│               ├── make.rs         # 创建托管指令
│               ├── take.rs         # 完成交易指令
│               └── refund.rs       # 退款指令
├── tests/
│   └── blueshift_anchor_escrow.ts # 测试套件
├── migrations/
│   └── deploy.ts                   # 部署脚本
├── Anchor.toml                     # Anchor 配置文件
├── Cargo.toml                      # Rust 项目配置
└── package.json                    # Node.js 项目配置
```

## 状态结构

```rust
pub struct Escrow {
    pub seed: u64,        // 唯一种子值
    pub maker: Pubkey,    // 创建者地址
    pub mint_a: Pubkey,   // Token A 的 mint 地址
    pub mint_b: Pubkey,   // Token B 的 mint 地址
    pub receive: u64,     // 期望收到的 Token B 数量
    pub bump: u8,        // PDA bump seed
}
```

## 安全特性

- ✅ **账户验证**: 使用 Anchor 的账户约束确保账户正确性
- ✅ **权限检查**: 验证签名者和账户所有权
- ✅ **PDA 安全**: 使用种子和 bump 生成安全的 PDA
- ✅ **金额验证**: 确保金额大于 0
- ✅ **自动账户管理**: 安全地创建和关闭关联代币账户

## 开发说明

### 同步程序 ID

如果修改了 keypair 文件，需要同步程序 ID：

```bash
anchor keys sync
```

这将自动更新 `lib.rs` 中的 `declare_id!` 和 `Anchor.toml` 中的程序 ID。

### 代码格式化

```bash
# 格式化 Rust 代码
cargo fmt

# 格式化 TypeScript 代码
yarn lint:fix
```

### 运行 Linter

```bash
yarn lint
```

## 常见问题

### Q: 为什么测试失败，提示 DeclaredProgramIdMismatch？

A: 这通常是因为 `declare_id!` 与部署 keypair 的地址不匹配。运行 `anchor keys sync` 来同步程序 ID。

### Q: 如何切换到不同的网络？

A: 使用 `solana config set --url <network>`，其中 network 可以是 `localhost`、`devnet` 或 `mainnet-beta`。

### Q: 支持哪些代币标准？

A: 当前完全支持 Token-2022 标准，也兼容标准 SPL Token 程序。

## 许可证

ISC

## 贡献

欢迎提交 Issue 和 Pull Request！

## 联系方式

- GitHub: [davidweb3-ctrl/blueshift_anchor_escrow](https://github.com/davidweb3-ctrl/blueshift_anchor_escrow)
