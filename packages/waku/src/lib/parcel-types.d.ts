interface ImportMeta {
  readonly env?: {
    readonly DEV?: boolean;
    readonly PROD?: boolean;
    readonly WAKU_BUILD_ID?: string;
    readonly WAKU_CONFIG_BASE_PATH?: string;
    readonly WAKU_CONFIG_RSC_BASE?: string;
  };
}
