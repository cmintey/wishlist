import { scryptAsync } from "@noble/hashes/scrypt.js";
import { constantTimeEqual } from "@oslojs/crypto/subtle";
import { decodeHex } from "@oslojs/encoding";
import { prisma } from "../client";
import { exit } from "process";

const PATCH_ID = "nullify-blank-passwords";
const EMPTY_STRING = "";

const generateScryptKey = async (data: string, salt: string, blockSize = 16) => {
    const encodedData = new TextEncoder().encode(data);
    const encodedSalt = new TextEncoder().encode(salt);

    const keyUint8Array = await scryptAsync(encodedData, encodedSalt, {
        N: 16384,
        r: blockSize,
        p: 1,
        dkLen: 64
    });

    return new Uint8Array(keyUint8Array);
};

const isPasswordEmpty = async (hash: string) => {
    const parts = hash.split(":");
    if (parts.length === 2) {
        const [salt, key] = parts;
        const targetKey = await generateScryptKey(EMPTY_STRING.normalize("NFKC"), salt, 8);
        const result = constantTimeEqual(targetKey, decodeHex(key));
        return result;
    }
    if (parts.length !== 3) return false;
    const [version, salt, key] = parts;
    if (version === "s2") {
        const targetKey = await generateScryptKey(EMPTY_STRING.normalize("NFKC"), salt);
        return constantTimeEqual(targetKey, decodeHex(key));
    }
    return false;
};

const isPatchApplied =
    (await prisma.patch.findUnique({
        where: {
            id: PATCH_ID
        }
    })) !== null;

if (isPatchApplied) {
    exit(0);
} else {
    console.log("Applying: '%s'", PATCH_ID);

    await prisma
        .$transaction(async (tx) => {
            const users = await tx.user.findMany({ select: { id: true, hashedPassword: true } });
            for (const user of users) {
                if (user.hashedPassword !== null && (await isPasswordEmpty(user.hashedPassword))) {
                    console.log("patching user password");
                    await tx.user.update({
                        data: {
                            hashedPassword: null
                        },
                        where: {
                            id: user.id
                        }
                    });
                }
            }
        })
        .then(() =>
            prisma.patch.create({
                data: {
                    id: PATCH_ID
                }
            })
        )
        .then(() => console.log("Patch '%s' applied successfully.", PATCH_ID))
        .catch((e) => {
            console.error("Error applying patch '%s'", PATCH_ID);
            console.error(e);
        });
}

await prisma.$disconnect();
