

export function formatDepartmentItem(d: any) {
    return {
      id: d.id,
      code: d.code,
      name: d.name,
      description: d.description || null,
      status: d.status,
      parentId: d.parentId || null,
      parent: d.parent ? { id: d.parent.id, code: d.parent.code, name: d.parent.name } : null,
      children: Array.isArray(d.children) ? d.children : [],
      userCount: d._count?.users ?? 0,
      subDepartmentCount: d._count?.children ?? 0,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  }

export function formatDepartmentDetail(d: any) {
    const formatted = formatDepartmentItem(d);
    return {
      ...formatted,
      activeEmployees: (d.users || []).map((u: any) => ({
        id: u.user.id,
        name: u.user.name,
        email: u.user.email,
        userCode: u.user.userCode,
        designation: u.user.employeeProfile?.designation || null,
        isPrimary: u.isPrimary,
        status: u.user.status,
      })),
      statistics: {
        totalEmployees: d._count?.users ?? 0,
        subDepartments: d._count?.children ?? 0,
        activeTasks: d._count?.tasks ?? 0,
        activeLeads: d._count?.leads ?? 0,
      },
    };
  }
