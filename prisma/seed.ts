import { departments, permissions, roles, userTypes } from './seed-definitions';
import { rolePermissionMap } from './seed-role-grants';

import "dotenv/config";

import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

const adapter = new PrismaMariaDb({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "slash_infotech_crm",
  connectionLimit: 5,
});

const prisma = new PrismaClient({ adapter });

// --------------------------------------------------
// 1. USER TYPES
// --------------------------------------------------

async function main() {
  console.log("Starting CRM database seeding...");

  // User types
  for (const item of userTypes) {
    await prisma.userType.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        description: item.description,
      },
      create: item,
    });
  }

  console.log("User types seeded.");

  // Roles
  for (const item of roles) {
    await prisma.role.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        description: item.description,
        isSystem: item.isSystem,
      },
      create: item,
    });
  }

  console.log("Roles seeded.");

  // Permissions
  for (const item of permissions) {
    await prisma.permission.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        module: item.module,
        action: item.action,
      },
      create: item,
    });
  }

  console.log(`${permissions.length} permissions seeded.`);

  // Departments
  for (const item of departments) {
    await prisma.department.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
      },
      create: item,
    });
  }

  console.log("Departments seeded.");

  // Role-permission assignments
  for (const [roleCode, permissionCodes] of Object.entries(
    rolePermissionMap,
  )) {
    const role = await prisma.role.findUnique({
      where: { code: roleCode },
    });

    if (!role) {
      throw new Error(`Role not found: ${roleCode}`);
    }

    for (const permissionCode of permissionCodes) {
      const permission = await prisma.permission.findUnique({
        where: { code: permissionCode },
      });

      if (!permission) {
        throw new Error(
          `Permission not found: ${permissionCode}`,
        );
      }

      let dataScope: "ALL" | "DEPARTMENT" | "ASSIGNED" | "OWN" = "ALL";
      if (
        roleCode === "DEVELOPER" ||
        roleCode === "SALES" ||
        roleCode === "ACCOUNTS" ||
        roleCode === "SUPPORT"
      ) {
        dataScope = "OWN";
      } else if (roleCode === "PROJECT_MANAGER") {
        dataScope = "DEPARTMENT";
      }

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {
          dataScope,
        },
        create: {
          roleId: role.id,
          permissionId: permission.id,
          dataScope,
        },
      });
    }
  }

  console.log("Role permissions assigned.");

  console.log("--------------------------------");
  console.log("CRM database seeding completed!");
  console.log(`User types: ${userTypes.length}`);
  console.log(`Roles: ${roles.length}`);
  console.log(`Permissions: ${permissions.length}`);
  console.log(`Departments: ${departments.length}`);
  console.log("--------------------------------");
}

main()
  .catch((error) => {
    console.error("CRM seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

