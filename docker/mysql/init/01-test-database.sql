-- PHPUnit (backend/.env.testing) runs against its own database, so RefreshDatabase never touches the
-- development data. MySQL runs this file only when the data volume is first created.
CREATE DATABASE IF NOT EXISTS api_workspace_test;
