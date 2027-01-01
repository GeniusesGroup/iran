"""Round trip through an actual local MCP stdio client. Uses fictitious case data only."""
import asyncio, json, os, sys, tempfile, zipfile
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]

async def test():
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        d = json.loads((ROOT/'blank.json').read_text(encoding='utf8'))
        d['docs'][0].update(title='نمونه',files=['f1'])
        d['body'] = 'مدرک [[d1]]'
        (root/'files').mkdir()
        Image.new('RGB',(64,80),'white').save(root/'files/f1.jpg')
        src = root/'case.json'
        src.write_text(json.dumps(d),encoding='utf8')
        env = {'DADFORM_DIR':temp,'PYTHONPATH':os.environ.get('PYTHONPATH','')}
        params = StdioServerParameters(command=sys.executable,args=[str(ROOT/'tools/dadform_mcp.py')],env=env)
        async with stdio_client(params) as streams, ClientSession(*streams) as client:
            await client.initialize()
            names = [x.name for x in (await client.list_tools()).tools]
            print(names)
            async def call(tool,**args):
                result=await client.call_tool(tool,args)
                assert not result.isError, result.content
                return json.loads(result.content[0].text)
            start=await call('inspect_case')
            assert start['refs']['d1']==8
            d['reasons'][0]['on']=False
            assert (await call('read_section',section='stage'))['stage']=='بدوی'
            invalid=await client.call_tool('update_draft',{'revision':start['revision'],'changes':{'stage':'unknown'}})
            assert invalid.isError
            d['stage']='تجدیدنظر'
            changed=await call('update_draft', revision=start['revision'], changes={'reasons':d['reasons'],'stage':d['stage']})
            assert (await call('read_section',section='stage'))['stage']==d['stage']
            body=await call('read_section',section='body',operator=True)
            assert body['body']=='مدرک ردیف ۷'
            stale=await client.call_tool('update_draft',{'revision':'old','changes':{'court':'wrong'}})
            assert stale.isError
            saved=await call('package_draft',revision=changed['revision'])
            with zipfile.ZipFile(root/saved['file']) as z:
                assert json.loads(z.read('case.json'))==d
                assert z.read('numbered/7-1.jpg')==(root/'files/f1.jpg').read_bytes()
            docs=await call('read_section',section='docs',operator=True)
            assert docs['docs'][0]['sourcePaths']==['files/f1.jpg']
            changes={'formType':'شکواییه','province':'تهران','county':'حوزهٔ نمونه','stage':'بدوی'}
            invalid=await client.call_tool('update_draft',{'revision':changed['revision'],'changes':changes})
            assert invalid.isError
            for party,role in zip(d['people'],['شاکی','مشتکی‌عنه']): party['role']=role
            changes['people']=d['people']
            changed=await call('update_draft',revision=changed['revision'],changes=changes)
            for key in changes:
                assert (await call('read_section',section=key))[key]==changes[key]
            assert 'review:شاکی' in changed['issues']
            invalid=await client.call_tool('update_draft',{'revision':changed['revision'],'changes':{'claims':[dict(d['claims'][0],amount='10')]}})
            assert invalid.isError
            saved=await call('package_draft',revision=changed['revision'])
            with zipfile.ZipFile(root/saved['file']) as z:
                assert json.loads(z.read('case.json'))==d|changes
            assert json.loads(src.read_text(encoding='utf8'))['reasons'][0]['on']
            # A second workspace starts from the exported numbered ZIP. New row
            # numbers must not change which bytes are associated with each ID.
            workspace=root/'roundtrip'
            with zipfile.ZipFile(root/saved['file']) as z:
                z.extractall(workspace)
            env['DADFORM_DIR']=str(workspace)
            new_params=StdioServerParameters(command=sys.executable,args=params.args,env=env)
            async with stdio_client(new_params) as s2, ClientSession(*s2) as second:
                await second.initialize()
                client=second
                start=await call('inspect_case')
                d['reasons'][0]['on']=True
                changed=await call('update_draft',revision=start['revision'],changes={'reasons':d['reasons']})
                docs=await call('read_section',section='docs',operator=True)
                assert docs['docs'][0]['row']==8
                assert docs['docs'][0]['sourcePaths']==['numbered/7-1.jpg']
                saved=await call('package_draft',revision=changed['revision'])
                with zipfile.ZipFile(workspace/saved['file']) as z:
                    assert z.read('numbered/8-1.jpg')==(root/'files/f1.jpg').read_bytes()
            print('MCP OK')

if __name__=='__main__':
    asyncio.run(test())
