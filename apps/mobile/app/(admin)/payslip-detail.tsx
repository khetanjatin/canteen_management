import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { FileText } from 'lucide-react-native';
import { PayslipReadonlyView } from '@/components/admin-people/payslip-readonly-view';
import { BackHeader } from '@/components/layout/mobile-headers';
import { EmptyState, ErrorState, Screen, SkeletonCardList } from '@/components/ui';
import { useAdminPayslipDetailQuery } from '@/hooks/use-admin-people-queries';
import { useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';

export default function AdminPayslipDetailScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { status, profile } = useAuth();
  const { payslipId = '' } = useLocalSearchParams<{ payslipId?: string }>();
  const detailQuery = useAdminPayslipDetailQuery(payslipId);

  if (status === 'authenticated' && profile && profile.role !== 'super_admin') {
    return <Redirect href="/(admin)" />;
  }

  return (
    <Screen
      header={
        <BackHeader
          title="Payslip Detail"
          subtitle="Read-only statement"
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/(admin)/payroll'))}
        />
      }
      refreshing={detailQuery.isFetching}
      onRefresh={() => void detailQuery.refetch()}
    >
      {detailQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : detailQuery.error ? (
        <ErrorState
          message={
            detailQuery.error instanceof Error
              ? detailQuery.error.message
              : 'Unable to load payslip.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      ) : detailQuery.data ? (
        <PayslipReadonlyView detail={detailQuery.data} />
      ) : (
        <EmptyState
          icon={<FileText size={22} color={theme.colors.textMuted} />}
          title="Payslip Not Found"
          message="Return to Payroll Summary and select another statement."
        />
      )}
    </Screen>
  );
}
