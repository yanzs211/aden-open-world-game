import sys,pyarrow.dataset as ds,pyarrow.compute as pc,pyarrow.parquet as pq,pyarrow.fs as fs,os,concurrent.futures as cf
s3=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ.get('HTTPS_PROXY'),tls_ca_file_path=os.environ.get('SSL_CERT_FILE',''))
th,ty=sys.argv[1:3]
d=ds.dataset(f'overturemaps-us-west-2/release/2026-12-16.0/theme={th}/type={ty}/',filesystem=s3,format='parquet')
X0,X1,Y0,Y1=44.93,45.09,12.735,12.91
f=(ds.field('bbox','xmin')<X1)&(ds.field('bbox','xmax')>X0)&(ds.field('bbox','ymin')<Y1)&(ds.field('bbox','ymax')>Y0)
t=d.to_table(filter=f);pq.write_table(t,f'{ty}.parquet');print(ty,len(t),t.column_names)
