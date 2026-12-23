import { SuppliesWorkspacePanel } from '@/components/workspace/supplies-workspace-panel';
import { loadSuppliesPageData } from '@/lib/workspace/page-loader';

export default async function SuppliesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialData = await loadSuppliesPageData(await searchParams);
  return <SuppliesWorkspacePanel initialData={initialData} routeMode="flat" />;
}
