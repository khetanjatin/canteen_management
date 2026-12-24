import { SuppliesWorkspacePanel } from '@/components/workspace/supplies-workspace-panel';
import { loadSuppliesPageData } from '@/lib/workspace/page-loader';

export default async function CanteenSuppliesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const initialData = await loadSuppliesPageData(await searchParams, id);
  return (
    <SuppliesWorkspacePanel
      key={initialData.canteen.id}
      initialData={initialData}
      routeMode="per_canteen"
    />
  );
}
