-- Refresh the Data API after the migration that creates the report table.
NOTIFY pgrst, 'reload schema';
