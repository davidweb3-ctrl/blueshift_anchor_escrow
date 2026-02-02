import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { BlueshiftAnchorEscrow } from "../target/types/blueshift_anchor_escrow";
import {
  createMint,
  createAccount,
  mintTo,
  getAccount,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  closeAccount,
  transferChecked,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { assert } from "chai";

describe("blueshift_anchor_escrow", () => {
  // Configure the client to use the local cluster.
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace
    .blueshiftAnchorEscrow as Program<BlueshiftAnchorEscrow>;

  const maker = Keypair.generate();
  const taker = Keypair.generate();

  let mintA: PublicKey;
  let mintB: PublicKey;
  let makerAtaA: PublicKey;
  let makerAtaB: PublicKey;
  let takerAtaA: PublicKey;
  let takerAtaB: PublicKey;

  const seed = new anchor.BN(Math.floor(Math.random() * 1000000));

  before(async () => {
    // Airdrop SOL to maker and taker
    const airdropMaker = await provider.connection.requestAirdrop(
      maker.publicKey,
      5 * LAMPORTS_PER_SOL
    );
    const airdropTaker = await provider.connection.requestAirdrop(
      taker.publicKey,
      5 * LAMPORTS_PER_SOL
    );

    await provider.connection.confirmTransaction(airdropMaker);
    await provider.connection.confirmTransaction(airdropTaker);

    // Create Mint A and Mint B (using Token-2022)
    mintA = await createMint(
      provider.connection,
      maker,
      maker.publicKey,
      null,
      6,
      Keypair.generate(),
      null,
      TOKEN_2022_PROGRAM_ID
    );

    mintB = await createMint(
      provider.connection,
      taker,
      taker.publicKey,
      null,
      6,
      Keypair.generate(),
      null,
      TOKEN_2022_PROGRAM_ID
    );

    // Get ATA addresses
    makerAtaA = getAssociatedTokenAddressSync(
      mintA,
      maker.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID
    );
    makerAtaB = getAssociatedTokenAddressSync(
      mintB,
      maker.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID
    );
    takerAtaA = getAssociatedTokenAddressSync(
      mintA,
      taker.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID
    );
    takerAtaB = getAssociatedTokenAddressSync(
      mintB,
      taker.publicKey,
      false,
      TOKEN_2022_PROGRAM_ID
    );

    // Create token accounts using getOrCreateAssociatedTokenAccount
    await createAccount(
      provider.connection,
      maker,
      mintA,
      maker.publicKey,
      undefined,
      undefined,
      TOKEN_2022_PROGRAM_ID
    );
    
    await createAccount(
      provider.connection,
      taker,
      mintB,
      taker.publicKey,
      undefined,
      undefined,
      TOKEN_2022_PROGRAM_ID
    );

    await createAccount(
      provider.connection,
      taker,
      mintA,
      taker.publicKey,
      undefined,
      undefined,
      TOKEN_2022_PROGRAM_ID
    );

    // Mint tokens to accounts
    await mintTo(
      provider.connection,
      maker,
      mintA,
      makerAtaA,
      maker,
      1000_000000,
      [],
      undefined,
      TOKEN_2022_PROGRAM_ID
    );
    
    await mintTo(
      provider.connection,
      taker,
      mintB,
      takerAtaB,
      taker,
      1000_000000,
      [],
      undefined,
      TOKEN_2022_PROGRAM_ID
    );

    console.log("Setup complete!");
    console.log("Maker:", maker.publicKey.toBase58());
    console.log("Taker:", taker.publicKey.toBase58());
    console.log("Mint A:", mintA.toBase58());
    console.log("Mint B:", mintB.toBase58());
  });

  it("Create escrow (make)", async () => {
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = getAssociatedTokenAddressSync(
      mintA,
      escrow,
      true,
      TOKEN_2022_PROGRAM_ID
    );

    const depositAmount = new anchor.BN(100_000000); // 100 tokens
    const receiveAmount = new anchor.BN(50_000000); // 50 tokens

    const tx = await program.methods
      .make(seed, receiveAmount, depositAmount)
      .accountsPartial({
        maker: maker.publicKey,
        escrow,
        mintA,
        mintB,
        makerAtaA,
        vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("Make transaction signature", tx);

    // Verify vault has tokens
    const vaultAccount = await getAccount(
      provider.connection,
      vault,
      null,
      TOKEN_2022_PROGRAM_ID
    );
    assert.equal(vaultAccount.amount.toString(), depositAmount.toString());
  });

  it("Refund escrow without maker_ata_a being closed - should succeed", async () => {
    const seed2 = new anchor.BN(seed.toNumber() + 1);
    
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed2.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = getAssociatedTokenAddressSync(
      mintA,
      escrow,
      true,
      TOKEN_2022_PROGRAM_ID
    );

    const depositAmount = new anchor.BN(50_000000);
    const receiveAmount = new anchor.BN(25_000000);

    // Create escrow
    await program.methods
      .make(seed2, receiveAmount, depositAmount)
      .accountsPartial({
        maker: maker.publicKey,
        escrow,
        mintA,
        mintB,
        makerAtaA,
        vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    // Get balance before refund
    const makerAtaABefore = await getAccount(
      provider.connection,
      makerAtaA,
      null,
      TOKEN_2022_PROGRAM_ID
    );

    // Refund
    const tx = await program.methods
      .refund()
      .accountsPartial({
        maker: maker.publicKey,
        escrow,
        mintA,
        vault,
        makerAtaA,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("Refund transaction signature", tx);

    // Verify tokens returned
    const makerAtaAAfter = await getAccount(
      provider.connection,
      makerAtaA,
      null,
      TOKEN_2022_PROGRAM_ID
    );
    assert.equal(
      makerAtaAAfter.amount.toString(),
      (BigInt(makerAtaABefore.amount.toString()) + BigInt(depositAmount.toString())).toString()
    );

    // Verify vault is closed
    try {
      await getAccount(provider.connection, vault, null, TOKEN_2022_PROGRAM_ID);
      assert.fail("Vault should be closed");
    } catch (e) {
      // Expected - vault should be closed
    }
  });

  it("Refund escrow after maker_ata_a is closed - should succeed with init_if_needed", async () => {
    const seed3 = new anchor.BN(seed.toNumber() + 2);
    
    const [escrow] = PublicKey.findProgramAddressSync(
      [
        Buffer.from("escrow"),
        maker.publicKey.toBuffer(),
        seed3.toArrayLike(Buffer, "le", 8),
      ],
      program.programId
    );

    const vault = getAssociatedTokenAddressSync(
      mintA,
      escrow,
      true,
      TOKEN_2022_PROGRAM_ID
    );

    const depositAmount = new anchor.BN(30_000000);
    const receiveAmount = new anchor.BN(15_000000);

    // Create escrow
    await program.methods
      .make(seed3, receiveAmount, depositAmount)
      .accountsPartial({
        maker: maker.publicKey,
        escrow,
        mintA,
        mintB,
        makerAtaA,
        vault,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("Escrow created, transferring remaining balance out of maker_ata_a...");

    // Get current balance in maker_ata_a (must be 0 to close SPL account)
    const makerAtaABalance = await getAccount(
      provider.connection,
      makerAtaA,
      null,
      TOKEN_2022_PROGRAM_ID
    );
    const amountToTransfer = makerAtaABalance.amount;
    if (amountToTransfer > 0n) {
      await transferChecked(
        provider.connection,
        maker,
        makerAtaA,
        mintA,
        takerAtaA,
        maker,
        amountToTransfer,
        6,
        [],
        undefined,
        TOKEN_2022_PROGRAM_ID
      );
    }

    console.log("Closing maker_ata_a...");

    // Close maker_ata_a (balance is now 0)
    await closeAccount(
      provider.connection,
      maker,
      makerAtaA,
      maker.publicKey,
      maker,
      [],
      undefined,
      TOKEN_2022_PROGRAM_ID
    );

    console.log("maker_ata_a closed!");

    // Verify maker_ata_a is closed
    try {
      await getAccount(provider.connection, makerAtaA, null, TOKEN_2022_PROGRAM_ID);
      assert.fail("maker_ata_a should be closed");
    } catch (e) {
      console.log("Confirmed: maker_ata_a is closed");
    }

    // Refund - should now succeed because of init_if_needed
    const tx = await program.methods
      .refund()
      .accountsPartial({
        maker: maker.publicKey,
        escrow,
        mintA,
        vault,
        makerAtaA,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        tokenProgram: TOKEN_2022_PROGRAM_ID,
        systemProgram: anchor.web3.SystemProgram.programId,
      })
      .signers([maker])
      .rpc();

    console.log("Refund after close transaction signature", tx);

    // Verify tokens returned and maker_ata_a was re-created
    const makerAtaAAfter = await getAccount(
      provider.connection,
      makerAtaA,
      null,
      TOKEN_2022_PROGRAM_ID
    );
    assert.equal(
      makerAtaAAfter.amount.toString(),
      depositAmount.toString(),
      "Should have received back the deposited amount"
    );

    console.log("✅ Successfully refunded even after maker_ata_a was closed!");
  });
});
